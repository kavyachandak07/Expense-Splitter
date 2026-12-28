import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Navbar() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const handleLogout = () => {
    logout();
    navigate('/login');
  };
  
  return (
    <header className="navbar">
      <Link to="/" className="navbar-brand">
      Expense Splitter
      </Link>
      <div className="navbar-actions">
        {user ? (
          <>
           <span className="muted">Hi, {user.name}</span>
           <button type="button" className="btn btn-secondary" onClick={handleLogout}>
              Logout
           </button>
          </>
        ) : (
          <>
            <Link to="/login">Login</Link>
            <Link to="/register">Register</Link>
          </>
           )}
           </div>
          </header>
         );
   }
