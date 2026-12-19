import logo from "../assets/logo.png";

export default function AuthCard({ title, subtitle, footer, children }) {
  return (
    <section className="auth-page">
      <div className="auth-card glass">
        <img className="auth-logo" src={logo} alt="" />
        <h1 className="auth-title">{title}</h1>
        {subtitle && <p className="auth-sub">{subtitle}</p>}
        {children}
        {footer && <p className="auth-footer">{footer}</p>}
      </div>
    </section>
  );
}
