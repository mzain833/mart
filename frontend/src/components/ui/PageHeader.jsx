import "./page-header.css";

export function PageHeader({
  eyebrow,
  title,
  subtitle,
  description,
  actions,
  children,
}) {
  const supportingText = subtitle ?? description;

  return (
    <header className="nx-page-header">
      <div className="nx-page-header__body">
        {eyebrow && <span className="nx-eyebrow">{eyebrow}</span>}
        {title && <h1 className="nx-page-header__title">{title}</h1>}
        {supportingText && (
          <p className="nx-page-header__subtitle">{supportingText}</p>
        )}
        {children}
      </div>

      {actions && <div className="nx-page-header__actions">{actions}</div>}
    </header>
  );
}

export default PageHeader;
