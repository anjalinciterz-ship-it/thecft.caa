import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { books } from '../data/books';
import { SectionHead } from './ui';
import { Icon } from './icons';

const trackCount = (book) =>
  book.audio ? book.audio.groups.reduce((n, g) => n + g.tracks.length, 0) : 0;

/* Center-stage carousel: the active book sits centre, its neighbours peek in
   from either edge and the row slides when a tab (or a peeking card) is picked.

   The row also answers to a swipe or a mouse drag, because readers arriving on a
   phone expect the cards to move with their finger. The gesture is horizontal
   only: touch-action keeps vertical scrolling, and a drag past the threshold
   commits one book while a shorter one springs back. */
export default function BookShowcase() {
  const [active, setActive] = useState(0);
  const stage = useRef(null);
  const drag = useRef(null);
  const suppressClick = useRef(false);

  /* The distance between two cards, read from the layout rather than repeated
     here: the step is a different gap at phone, tablet and desktop widths. */
  const stepPx = () => {
    const cards = [...stage.current.querySelectorAll('.bs-card')];
    const center = cards.find((c) => c.classList.contains('is-center'));
    const right = cards.find((c) => c !== center && c.getBoundingClientRect().left > center.getBoundingClientRect().left);
    return right ? right.getBoundingClientRect().left - center.getBoundingClientRect().left : 0;
  };

  const start = (e) => {
    if (e.button > 0) return;
    /* A gesture can only swallow the click it caused. Clearing the flag here
       rather than in the click handler means a swipe followed by a real tap
       cannot lose the tap to the swipe that came before it. */
    suppressClick.current = false;
    drag.current = { x: e.clientX, moved: 0, step: stepPx() };
    stage.current.classList.add('is-dragging');
    /* Window listeners, not the stage's own: the finger leaves the element long
       before the gesture ends, and capturing the pointer here would move the
       click onto the stage and break tapping a peeking card. */
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  const move = (e) => {
    const d = drag.current;
    if (!d || !stage.current) return;
    d.moved = e.clientX - d.x;
    /* Past a few pixels this is a drag, whatever the browser calls it, and the
       click the mouse leaves behind must not also pick a card. */
    if (Math.abs(d.moved) > 8) suppressClick.current = true;
    stage.current.style.setProperty('--drag', `${d.moved}px`);
  };

  const end = () => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', end);
    window.removeEventListener('pointercancel', end);
    const el = stage.current;
    if (!el) return;
    el.classList.remove('is-dragging');
    el.style.setProperty('--drag', '0px');
    /* Past a sixth of a card the gesture is a deliberate slide; under that it
       was a tap with a shaky hand and the row springs back. */
    const commit = Math.max(36, d.step * 0.16);
    if (Math.abs(d.moved) >= commit) {
      const dir = d.moved < 0 ? 1 : -1;
      setActive((a) => (a + dir + books.length) % books.length);
    }
  };

  return (
    <section className="bs-band">
      <div className="container">
        <SectionHead
          eyebrow="Books By Zalah"
          title="Insights for a More"
          accent="Conscious Life"
          sub="Practical wisdom drawn from over two decades of teaching: books to support your journey toward clarity, peace and purpose."
        />
      </div>

      <div className="bs-tabs" role="tablist" aria-label="Books by Zalah">
        {books.map((b, i) => (
          <button
            key={b.slug}
            type="button"
            role="tab"
            aria-selected={i === active}
            className={i === active ? 'bs-tab active' : 'bs-tab'}
            onClick={() => setActive(i)}
          >
            {b.title}
          </button>
        ))}
      </div>

      <div
        className="bs-stage"
        ref={stage}
        onPointerDown={start}
        aria-roledescription="carousel"
        aria-label="Books by Zalah, swipe or use the names above"
      >
        {books.map((b, i) => {
          const off = (i - active + books.length) % books.length;
          const pos = off === 0 ? 0 : off === 1 ? 1 : -1;
          const center = pos === 0;
          const tracks = trackCount(b);
          return (
            <article
              key={b.slug}
              className={center ? 'bs-card is-center' : 'bs-card'}
              style={{ '--pos': pos }}
              aria-hidden={!center}
              onClick={center ? undefined : () => {
                // A swipe that ends on a card is not a tap on it.
                if (suppressClick.current) {
                  suppressClick.current = false;
                  return;
                }
                setActive(i);
              }}
            >
              <div className="bs-copy">
                <span className="bs-num">{b.num}</span>
                <h3>{b.title}</h3>
                <p className="bs-sub">{b.subtitle}</p>
                <p className="bs-blurb">{b.blurb}</p>
                {tracks ? <span className="bs-tracks">{tracks} audio tracks</span> : null}
                <Link
                  to={`/books/${b.slug}`}
                  className="bs-cta"
                  tabIndex={center ? 0 : -1}
                  aria-label={`Explore The Book, ${b.title}`}
                >
                  Explore The Book
                  <span className="bs-cta-ico">
                    <Icon name="arrow" size={14} />
                  </span>
                </Link>
              </div>
              <div className="bs-art">
                <img
                  src={b.cover.front}
                  srcSet={`${b.cover.frontSmall} 560w, ${b.cover.front} 1024w`}
                  sizes="(max-width: 860px) 60vw, 42vw"
                  alt={`${b.title} front cover`}
                  loading="lazy"
                />
              </div>
            </article>
          );
        })}
      </div>

      <div className="bs-nav">
        <button
          type="button"
          className="bs-arrow"
          aria-label="Previous book"
          onClick={() => setActive((a) => (a - 1 + books.length) % books.length)}
        >
          <Icon name="chevron" size={18} className="rot-l" />
        </button>
        <div className="slider-dots bs-dots">
          {books.map((b, i) => (
            <button
              key={b.slug}
              type="button"
              className={`slider-dot${i === active ? ' is-active' : ''}`}
              aria-label={`Show ${b.title}`}
              aria-current={i === active}
              onClick={() => setActive(i)}
            />
          ))}
        </div>
        <button
          type="button"
          className="bs-arrow"
          aria-label="Next book"
          onClick={() => setActive((a) => (a + 1) % books.length)}
        >
          <Icon name="chevron" size={18} className="rot-r" />
        </button>
      </div>

      <div className="container text-center mt-32">
        <Link to="/books" className="btn btn-ghost">
          Visit The Books →
        </Link>
      </div>
    </section>
  );
}
