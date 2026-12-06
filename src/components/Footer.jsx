import { Link } from 'react-router-dom';
import { site } from '../data/site';
import { Icon } from './icons';

// Columns mirror the reference footer layout, but every entry is a page or
// action this site actually has.
const COLS = [
  {
    head: 'About',
    links: [
      { to: '/about', label: 'About Us' },
      { to: '/testimonials', label: 'Testimonials' },
      { to: '/blog', label: 'Insights & Blog' },
      { to: '/faq', label: 'FAQs' },
      { to: '/books', label: 'Books by Zalah' },
    ],
  },
  {
    head: 'Programs',
    // Two of the four labels are long enough to break mid-phrase inside a
    // half-width phone column, so these two columns take the whole row.
    wide: true,
    links: [
      { to: '/courses', label: 'All Courses' },
      { to: '/course/accelerator', label: 'Consciousness Accelerator' },
      { to: '/course/sa1', label: 'Spiritual Awakening I' },
      { to: '/course/complete', label: 'The Complete Path' },
    ],
  },
  {
    head: 'Account',
    links: [
      { to: '/login', label: 'Sign In' },
      { to: '/signup', label: 'Register' },
      { to: '/dashboard', label: 'Dashboard' },
    ],
  },
  {
    head: 'Connect',
    wide: true,
    links: [
      { to: '/connect', label: 'Contact Us' },
      { to: '/wisdom-call', label: 'Wednesday Wisdom Class' },
      { to: '/courses', label: 'CFT Community' },
      { to: '/dashboard/calls?tab=bookings', label: 'Book a Call' },
    ],
  },
  {
    head: 'Legal',
    // The one place these two links appear: the bottom bar used to repeat them.
    row: true,
    links: [
      { to: '/privacy', label: 'Privacy Policy' },
      { to: '/terms', label: 'Terms of Service' },
    ],
  },
];

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="ft-cols">
        {COLS.map((col) => (
          <div key={col.head} className={`ft-col${col.row ? ' ft-row' : ''}${col.wide ? ' ft-wide' : ''}`}>
            <h4>{col.head}</h4>
            <ul>
              {col.links.map((l) => (
                <li key={l.label}>
                  {l.to ? (
                    <Link to={l.to}>{l.label}</Link>
                  ) : (
                    <a href={l.href} target="_blank" rel="noreferrer">
                      {l.label}
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}

        <div className="ft-col ft-follow ft-row">
          <h4>Follow Us</h4>
          <div className="ft-socials">
            {site.socials.map((s) => (
              <a
                key={s.key}
                href={s.url}
                target="_blank"
                rel="noreferrer"
                title={`${s.label} ${s.handle}`}
                aria-label={s.label}
              >
                <Icon name={s.icon} size={22} />
              </a>
            ))}
          </div>
        </div>
      </div>

      <div className="ft-bottom">
        <div className="ft-bottom-in">
          <img className="ft-feather" src={site.crest} alt="" width="288" height="288" loading="lazy" decoding="async" />
          <div className="ft-legal">
            <span className="ft-copy">{site.name}</span>
            <span className="ft-copy">&copy; {new Date().getFullYear()} (copyright)</span>
          </div>
          <a className="ft-made" href="https://vaibhavbuilds.space/" target="_blank" rel="noreferrer">
            Developed by Vaibhav
          </a>
        </div>
      </div>
    </footer>
  );
}
