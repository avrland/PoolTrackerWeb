import DarkModeToggle from './DarkModeToggle.jsx'
import { Link, useLocation, useMatch, useNavigate } from 'react-router-dom'
import Icon from './Icon.jsx'
import CurrentStatus from './CurrentStatus.jsx'

export default function Layout({ children }) {
  const details = useMatch('/pool/:id')
  const { state } = useLocation()
  const navigate = useNavigate()

  function returnToDashboard() {
    if (state?.dashboardKey) navigate(-1)
    else navigate('/', { replace: true, state: { origin: details.params.id } })
  }

  return (
    <div className="text-on-surface font-body-md min-h-screen flex flex-col relative overflow-x-clip">
      {/* Background Overlay */}
      <div className="fixed inset-0 z-[-1] bg-hero-pattern opacity-30"></div>
      <div className="fixed inset-0 z-[-1] bg-gradient-to-b hero-overlay from-surface-overlay/40 via-background/90 to-background"></div>

      {/* Top App Bar */}
      <header className="app-header bg-surface-glass/70 backdrop-blur-lg border-b border-white/50 shadow-[0_2px_10px_rgba(0,0,0,0.02)] fixed top-0 w-full z-50 transition-all">
        <div className="flex items-center justify-between h-16 px-4 md:px-6 w-full max-w-container-max mx-auto">
          {details ? (
            <button onClick={returnToDashboard} className="flex items-center gap-2 min-h-11 text-primary font-bold hover:underline">
              <Icon name="arrow_back" variant="outlined" size={22} />
              Wszystkie obiekty
            </button>
          ) : <Link to="/" className="flex items-center gap-3 hover:opacity-80 transition-opacity">
            <img
              alt="Logo"
              className="w-8 h-8 rounded-lg shrink-0 shadow-sm"
              src="/assets/img/logo.png"
            />
            <h1 className="font-headline-md text-lg font-bold text-primary tracking-tight">
              basen.bialystok.pl<sup className="ml-1 text-[10px] font-medium tracking-normal">beta</sup>
            </h1>
          </Link>}

          <CurrentStatus showTotal className="hidden sm:flex ml-3 shadow-sm" />

          <DarkModeToggle />
        </div>
      </header>

      {/* Main Canvas */}
      <main className={`flex-1 w-full max-w-container-max mx-auto px-margin-mobile pb-stack-xl flex flex-col gap-stack-xl ${details ? 'pt-16 lg:pt-24' : 'pt-[104px]'}`}>
        {children}
      </main>

      {/* Footer */}
      <footer className="app-footer bg-surface-glass/80 backdrop-blur-md border-t border-white/60 shadow-[0_-4px_24px_rgba(0,0,0,0.02)] w-full mt-auto relative z-10">
        <div className="flex flex-col md:flex-row justify-between items-center gap-6 py-8 px-6 w-full max-w-container-max mx-auto">
          <div className="flex items-center gap-3">
            <img
              alt="BOSiR Logo"
              className="w-8 h-8 rounded-lg shadow-sm"
              src="/assets/img/logo.png"
            />
            <h2 className="font-headline-sm text-[15px] font-bold text-primary tracking-tight">
              basen.bialystok.pl
            </h2>
          </div>
          <nav className="flex flex-wrap justify-center gap-x-6 gap-y-3">
            <a className="text-[12px] font-medium text-outline hover:text-primary transition-colors tracking-wide" href="https://www.facebook.com/basenbialystok/">
              Profil na Facebooku
            </a>
          </nav>
          <p className="text-[11px] text-outline-variant text-center md:text-right font-medium tracking-wide">
            © 2026 basen.bialystok.pl
          </p>
        </div>
      </footer>
    </div>
  )
}
