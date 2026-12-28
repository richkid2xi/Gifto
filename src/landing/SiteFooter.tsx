import { InstallAppButton } from "../components/InstallAppButton";
import { StaavloLogo } from "../components/AppShared";
import "./landing.css";

export type SiteFooterItem = {
  label: string;
  onClick?: () => void;
  href?: string;
};

export type SiteFooterColumn = {
  title: string;
  items: SiteFooterItem[];
};

export function SiteFooter({
  go,
  dark,
  description,
  columns,
  meta,
  showInstall = false,
}: {
  go: (to: string) => void;
  dark: boolean;
  description: string;
  columns: SiteFooterColumn[];
  meta: string[];
  showInstall?: boolean;
}) {
  return (
    <footer className="gf-footer">
      <div className="gf-footer__panel">
        <div className="gf-footer__top">
          <div className="gf-footer__brand">
            <StaavloLogo onClick={() => go("/")} dark={dark} />
            <p>{description}</p>
            {showInstall && <InstallAppButton />}
          </div>
          <div className="gf-footer__links">
            {columns.map((column) => (
              <div className="gf-footer__column" key={column.title}>
                <strong>{column.title}</strong>
                {column.items.map((item, index) =>
                  item.href ? (
                    <a key={`${item.label}-${index}`} href={item.href}>
                      {item.label}
                    </a>
                  ) : item.onClick ? (
                    <button type="button" key={`${item.label}-${index}`} onClick={item.onClick}>
                      {item.label}
                    </button>
                  ) : (
                    <span key={`${item.label}-${index}`}>{item.label}</span>
                  ),
                )}
              </div>
            ))}
          </div>
        </div>
        <div className="gf-footer__bottom">
          <div className="gf-footer__meta">
            {meta.map((item) => (
              <span key={item}>{item}</span>
            ))}
          </div>
          <div className="gf-footer__copy">© 2026 Staavlo</div>
        </div>
        <div className="gf-footer__watermark" aria-hidden="true">
          Staavlo
        </div>
      </div>
    </footer>
  );
}
