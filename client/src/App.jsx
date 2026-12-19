
import Features from './components/Features'
import './App.css'
import Navbar from './components/Navbar'

function App() {
  return (
    <div>
      <Navbar />

      <section className="hero-section" id="home">
        <p className="tagline">
          रिश्ता भाई-भाई का, हिसाब π-π का! ❤️
        </p>

        <h1>
          Split expenses,
          <br />
          not friendships.
        </h1>

        <p className="hero-description">
          Track shared expenses, manage group balances and
          settle up with friends — all in one place.
        </p>

        <button className="hero-button">
          Create Your Group →
        </button>

        <p className="hero-note">
          Simple · Transparent · Hassle-free
        </p>
      </section>

      <Features />
    </div>
  )
}

export default App
