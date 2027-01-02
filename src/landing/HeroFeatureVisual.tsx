import { CheckBadge } from "./HeroPayment";

/**
 * Hero photo with a real HTML glass card over it, used on the People and
 * Business pages. The card is sized with container queries so it keeps the
 * same proportions as the baked card in the source image at any width.
 */
export function HeroFeatureVisual({
  src,
  srcSet,
  sizes,
  alt,
  width,
  height,
  badge,
  sub,
  className,
}: {
  src: string;
  srcSet?: string;
  sizes?: string;
  alt: string;
  width: number;
  height: number;
  badge: string;
  sub: string;
  className?: string;
}) {
  return (
    <div className={`gf-feature${className ? ` ${className}` : ""}`}>
      <div className="gf-feature__float">
        <img
          className="gf-feature__image"
          src={src}
          srcSet={srcSet}
          sizes={sizes}
          alt={alt}
          width={width}
          height={height}
          draggable={false}
        />
        <div className="hero-feature-card" aria-hidden="true">
          <div className="hero-feature-card__inner">
            <span className="hero-feature-card__badge">
              <CheckBadge className="hero-feature-card__badge-icon" />
              {badge}
            </span>
            <strong className="hero-feature-card__currencies">
              NGN · GHS · KES ·
              <br />
              XOF · RWF
            </strong>
            <p className="hero-feature-card__sub">{sub}</p>
          </div>
        </div>
      </div>
    </div>
  );
}
