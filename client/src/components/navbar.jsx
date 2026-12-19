

function Navbar() {
  return (
    <nav className="navbar">
      <h2>Expense Splitter</h2>

      <div className="nav-links">
      <a href="#home" onClick={() => {
  document.getElementById('home')?.scrollIntoView({ behavior: 'smooth' })
}}>
  Home
</a>
        <a href="#features">Features</a>
      </div>

      <div className="nav-buttons">
        <button className="login-btn">Login</button>
        <button className="signup-btn">Sign Up</button>
      </div>
    </nav>
  )
}

export default Navbar
