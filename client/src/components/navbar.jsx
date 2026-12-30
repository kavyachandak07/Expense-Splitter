
function Navbar({ onLoginClick, onSignupClick, onHomeClick }) {
  return (
    <nav className="navbar">
      <h2>Expense Splitter</h2>

      <div className="nav-links">
        <a href="#home" onClick={onHomeClick}>
          Home
        </a>

        <a href="#features" onClick={onHomeClick}>
          Features
        </a>
      </div>

      <div className="nav-buttons">
        <button
          className="login-btn"
          onClick={onLoginClick}
        >
          Login
        </button>

        <button
          className="signup-btn"
          onClick={onSignupClick}
        >
          Sign Up
        </button>
      </div>
    </nav>
  )
}
export default Navbar