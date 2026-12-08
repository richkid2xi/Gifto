export const walletWorkspaces = ["Phantom", "Solflare", "Backpack"] as const;
export type WalletWorkspace = (typeof walletWorkspaces)[number];

const storageKey = "gifto:active-wallet-workspace";
const changeEvent = "gifto:workspace-update";

export function getActiveWorkspace(): WalletWorkspace {
  if (typeof window === "undefined") return walletWorkspaces[0];
  const stored = window.localStorage.getItem(storageKey);
  return walletWorkspaces.find((workspace) => workspace === stored) || walletWorkspaces[0];
}

export function setActiveWorkspace(workspace: WalletWorkspace): void {
  window.localStorage.setItem(storageKey, workspace);
  window.dispatchEvent(new Event(changeEvent));
}

export function subscribeToWorkspaceUpdates(listener: () => void): () => void {
  window.addEventListener(changeEvent, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(changeEvent, listener);
    window.removeEventListener("storage", listener);
  };
}
