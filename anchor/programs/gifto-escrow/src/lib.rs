use anchor_lang::prelude::*;
use anchor_lang::solana_program::{program::invoke, system_instruction};
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token_interface::{
    self, CloseAccount, Mint, TokenAccount, TokenInterface, TransferChecked,
};
use std::str::FromStr;

declare_id!("Fxs1kvBWrbb12Kx4gYXoBf697JPDPRWY8HhB6xfZFMjA");

#[program]
pub mod gifto_escrow {
    use super::*;

    pub fn initialize_config(ctx: Context<InitializeConfig>) -> Result<()> {
        let expected = Pubkey::from_str(env!("SOLANA_ESCROW_AUTHORITY_PUBKEY"))
            .map_err(|_| error!(EscrowError::InvalidAuthorityConfiguration))?;
        require_keys_eq!(
            ctx.accounts.admin.key(),
            expected,
            EscrowError::Unauthorized
        );
        let treasury = Pubkey::from_str(env!("SOLANA_TREASURY_PUBKEY"))
            .map_err(|_| error!(EscrowError::InvalidTreasuryConfiguration))?;
        ctx.accounts.config.authority = expected;
        ctx.accounts.config.treasury = treasury;
        ctx.accounts.config.bump = ctx.bumps.config;
        Ok(())
    }

    pub fn lock_sol(
        ctx: Context<LockSol>,
        gift_id: [u8; 32],
        amount: u64,
        expires_at: i64,
    ) -> Result<()> {
        require!(amount > 0, EscrowError::InvalidAmount);
        require!(expires_at > Clock::get()?.unix_timestamp, EscrowError::InvalidExpiry);

        let escrow = &mut ctx.accounts.escrow;
        escrow.sender = ctx.accounts.sender.key();
        escrow.authority = ctx.accounts.config.authority;
        escrow.mint = Pubkey::default();
        escrow.amount = amount;
        escrow.expires_at = expires_at;
        escrow.gift_id = gift_id;
        escrow.status = EscrowStatus::Locked as u8;
        escrow.bump = ctx.bumps.escrow;

        invoke(
            &system_instruction::transfer(
                &ctx.accounts.sender.key(),
                &escrow.key(),
                amount,
            ),
            &[
                ctx.accounts.sender.to_account_info(),
                escrow.to_account_info(),
                ctx.accounts.system_program.to_account_info(),
            ],
        )?;
        Ok(())
    }

    pub fn lock_token(
        ctx: Context<LockToken>,
        gift_id: [u8; 32],
        amount: u64,
        expires_at: i64,
    ) -> Result<()> {
        require!(amount > 0, EscrowError::InvalidAmount);
        require!(expires_at > Clock::get()?.unix_timestamp, EscrowError::InvalidExpiry);

        let escrow = &mut ctx.accounts.escrow;
        escrow.sender = ctx.accounts.sender.key();
        escrow.authority = ctx.accounts.config.authority;
        escrow.mint = ctx.accounts.mint.key();
        escrow.amount = amount;
        escrow.expires_at = expires_at;
        escrow.gift_id = gift_id;
        escrow.status = EscrowStatus::Locked as u8;
        escrow.bump = ctx.bumps.escrow;

        token_interface::transfer_checked(
            CpiContext::new(
                ctx.accounts.token_program.to_account_info(),
                TransferChecked {
                    from: ctx.accounts.sender_tokens.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.vault.to_account_info(),
                    authority: ctx.accounts.sender.to_account_info(),
                },
            ),
            amount,
            ctx.accounts.mint.decimals,
        )?;
        Ok(())
    }

    pub fn release_sol(ctx: Context<ReleaseSol>) -> Result<()> {
        require!(
            ctx.accounts.escrow.status == EscrowStatus::Locked as u8,
            EscrowError::EscrowNotLocked
        );

        let rent_reserve = Rent::get()?.minimum_balance(ctx.accounts.escrow.to_account_info().data_len());
        let escrow_lamports = ctx.accounts.escrow.to_account_info().lamports();
        require!(
            escrow_lamports >= ctx.accounts.escrow.amount.saturating_add(rent_reserve),
            EscrowError::InsufficientEscrowBalance
        );
        **ctx.accounts.escrow.to_account_info().try_borrow_mut_lamports()? -=
            ctx.accounts.escrow.amount;
        **ctx.accounts.payout_wallet.to_account_info().try_borrow_mut_lamports()? +=
            ctx.accounts.escrow.amount;
        ctx.accounts.escrow.status = EscrowStatus::Released as u8;
        Ok(())
    }

    pub fn release_token(ctx: Context<ReleaseToken>) -> Result<()> {
        require!(
            ctx.accounts.escrow.status == EscrowStatus::Locked as u8,
            EscrowError::EscrowNotLocked
        );

        let signer_seeds: &[&[u8]] = &[
            b"escrow",
            ctx.accounts.escrow.sender.as_ref(),
            ctx.accounts.escrow.gift_id.as_ref(),
            &[ctx.accounts.escrow.bump],
        ];
        token_interface::transfer_checked(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                TransferChecked {
                    from: ctx.accounts.vault.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.payout_tokens.to_account_info(),
                    authority: ctx.accounts.escrow.to_account_info(),
                },
                &[signer_seeds],
            ),
            ctx.accounts.escrow.amount,
            ctx.accounts.mint.decimals,
        )?;
        token_interface::close_account(CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            CloseAccount {
                account: ctx.accounts.vault.to_account_info(),
                destination: ctx.accounts.authority.to_account_info(),
                authority: ctx.accounts.escrow.to_account_info(),
            },
            &[signer_seeds],
        ))?;
        ctx.accounts.escrow.status = EscrowStatus::Released as u8;
        Ok(())
    }

    pub fn refund_sol(ctx: Context<RefundSol>) -> Result<()> {
        require!(
            Clock::get()?.unix_timestamp >= ctx.accounts.escrow.expires_at,
            EscrowError::EscrowNotExpired
        );
        require!(
            ctx.accounts.escrow.status == EscrowStatus::Locked as u8,
            EscrowError::EscrowNotLocked
        );

        let amount = ctx.accounts.escrow.amount;
        **ctx.accounts.escrow.to_account_info().try_borrow_mut_lamports()? -= amount;
        **ctx.accounts.sender.to_account_info().try_borrow_mut_lamports()? += amount;
        ctx.accounts.escrow.status = EscrowStatus::Refunded as u8;
        Ok(())
    }

    pub fn refund_token(ctx: Context<RefundToken>) -> Result<()> {
        require!(
            Clock::get()?.unix_timestamp >= ctx.accounts.escrow.expires_at,
            EscrowError::EscrowNotExpired
        );
        require!(
            ctx.accounts.escrow.status == EscrowStatus::Locked as u8,
            EscrowError::EscrowNotLocked
        );

        let signer_seeds: &[&[u8]] = &[
            b"escrow",
            ctx.accounts.escrow.sender.as_ref(),
            ctx.accounts.escrow.gift_id.as_ref(),
            &[ctx.accounts.escrow.bump],
        ];
        token_interface::transfer_checked(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.to_account_info(),
                TransferChecked {
                    from: ctx.accounts.vault.to_account_info(),
                    mint: ctx.accounts.mint.to_account_info(),
                    to: ctx.accounts.sender_tokens.to_account_info(),
                    authority: ctx.accounts.escrow.to_account_info(),
                },
                &[signer_seeds],
            ),
            ctx.accounts.escrow.amount,
            ctx.accounts.mint.decimals,
        )?;
        token_interface::close_account(CpiContext::new_with_signer(
            ctx.accounts.token_program.to_account_info(),
            CloseAccount {
                account: ctx.accounts.vault.to_account_info(),
                destination: ctx.accounts.sender.to_account_info(),
                authority: ctx.accounts.escrow.to_account_info(),
            },
            &[signer_seeds],
        ))?;
        ctx.accounts.escrow.status = EscrowStatus::Refunded as u8;
        Ok(())
    }
}

#[derive(Accounts)]
pub struct InitializeConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(init, payer = admin, space = 8 + Config::INIT_SPACE, seeds = [b"config"], bump)]
    pub config: Account<'info, Config>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(gift_id: [u8; 32])]
pub struct LockSol<'info> {
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        init,
        payer = sender,
        space = 8 + Escrow::INIT_SPACE,
        seeds = [b"escrow", sender.key().as_ref(), gift_id.as_ref()],
        bump
    )]
    pub escrow: Account<'info, Escrow>,
    #[account(mut)]
    pub sender: Signer<'info>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
#[instruction(gift_id: [u8; 32])]
pub struct LockToken<'info> {
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        init,
        payer = sender,
        space = 8 + Escrow::INIT_SPACE,
        seeds = [b"escrow", sender.key().as_ref(), gift_id.as_ref()],
        bump
    )]
    pub escrow: Account<'info, Escrow>,
    #[account(
        init,
        payer = sender,
        associated_token::mint = mint,
        associated_token::authority = escrow,
        associated_token::token_program = token_program
    )]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(mut)]
    pub sender: Signer<'info>,
    #[account(mut, token::mint = mint, token::authority = sender, token::token_program = token_program)]
    pub sender_tokens: InterfaceAccount<'info, TokenAccount>,
    pub mint: InterfaceAccount<'info, Mint>,
    pub token_program: Interface<'info, TokenInterface>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct ReleaseSol<'info> {
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, close = authority, constraint = escrow.mint == Pubkey::default(), seeds = [b"escrow", escrow.sender.as_ref(), escrow.gift_id.as_ref()], bump = escrow.bump)]
    pub escrow: Account<'info, Escrow>,
    #[account(mut, address = config.authority)]
    pub authority: Signer<'info>,
    /// CHECK: The treasury address is fixed in the initialized program config.
    #[account(mut, address = config.treasury)]
    pub payout_wallet: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct ReleaseToken<'info> {
    #[account(seeds = [b"config"], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(mut, close = authority, constraint = escrow.mint == mint.key(), seeds = [b"escrow", escrow.sender.as_ref(), escrow.gift_id.as_ref()], bump = escrow.bump)]
    pub escrow: Account<'info, Escrow>,
    #[account(mut, address = config.authority)]
    pub authority: Signer<'info>,
    /// CHECK: The treasury address is fixed in the initialized program config.
    #[account(address = config.treasury)]
    pub treasury: UncheckedAccount<'info>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = escrow, associated_token::token_program = token_program)]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = authority,
        associated_token::mint = mint,
        associated_token::authority = treasury,
        associated_token::token_program = token_program
    )]
    pub payout_tokens: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct RefundSol<'info> {
    #[account(mut, close = sender, has_one = sender, constraint = escrow.mint == Pubkey::default(), seeds = [b"escrow", sender.key().as_ref(), escrow.gift_id.as_ref()], bump = escrow.bump)]
    pub escrow: Account<'info, Escrow>,
    #[account(mut)]
    pub sender: Signer<'info>,
}

#[derive(Accounts)]
pub struct RefundToken<'info> {
    #[account(mut, close = sender, has_one = sender, constraint = escrow.mint == mint.key(), seeds = [b"escrow", sender.key().as_ref(), escrow.gift_id.as_ref()], bump = escrow.bump)]
    pub escrow: Account<'info, Escrow>,
    #[account(mut)]
    pub sender: Signer<'info>,
    pub mint: InterfaceAccount<'info, Mint>,
    #[account(mut, associated_token::mint = mint, associated_token::authority = escrow, associated_token::token_program = token_program)]
    pub vault: InterfaceAccount<'info, TokenAccount>,
    #[account(mut, token::mint = mint, token::authority = sender, token::token_program = token_program)]
    pub sender_tokens: InterfaceAccount<'info, TokenAccount>,
    pub token_program: Interface<'info, TokenInterface>,
}

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub authority: Pubkey,
    pub treasury: Pubkey,
    pub bump: u8,
}

#[account]
#[derive(InitSpace)]
pub struct Escrow {
    pub sender: Pubkey,
    pub authority: Pubkey,
    pub mint: Pubkey,
    pub amount: u64,
    pub expires_at: i64,
    pub gift_id: [u8; 32],
    pub status: u8,
    pub bump: u8,
}

#[repr(u8)]
enum EscrowStatus {
    Locked = 0,
    Released = 1,
    Refunded = 2,
}

#[error_code]
pub enum EscrowError {
    #[msg("The amount must be greater than zero.")]
    InvalidAmount,
    #[msg("The expiry must be in the future.")]
    InvalidExpiry,
    #[msg("The configured escrow authority is invalid.")]
    InvalidAuthorityConfiguration,
    #[msg("The configured settlement treasury is invalid.")]
    InvalidTreasuryConfiguration,
    #[msg("The signer is not the configured escrow authority.")]
    Unauthorized,
    #[msg("The escrow has expired.")]
    EscrowExpired,
    #[msg("The escrow has not expired yet.")]
    EscrowNotExpired,
    #[msg("The escrow is not locked.")]
    EscrowNotLocked,
    #[msg("The escrow account has insufficient funds.")]
    InsufficientEscrowBalance,
}
