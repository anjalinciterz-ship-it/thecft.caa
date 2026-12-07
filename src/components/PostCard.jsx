import { Link } from 'react-router-dom';
import { categoryLabel, postMeta } from '../data/blog';
import { Icon } from './icons';

/* Editorial library card. The title is the single link (stretched over the
   card via ::after), so the whole card is clickable without nested controls.
   `linkTabIndex` exists for the duplicated marquee on the home page: that copy
   is aria-hidden, so its link has to leave the tab order with it. */
export default function PostCard({ p, level = 2, linkTabIndex }) {
  const meta = postMeta(p);
  const Heading = `h${level}`;

  return (
    <article className="bl-card">
      <div className="bl-media">
        {meta.cover ? (
          // Every insight cover in the library is the same 1400x800 plate.
          <img src={meta.cover} alt={p.coverAlt || p.title} width="1400" height="800" loading="lazy" />
        ) : (
          <span className="bl-media-ph" aria-hidden="true">
            <Icon name="lotus" size={30} />
          </span>
        )}
      </div>
      <div className="bl-card-body">
        <span className="bl-cat">{categoryLabel(p.category)}</span>
        <Heading className="bl-card-head">
          <Link className="bl-card-title" to={`/blog/${p.slug}`} tabIndex={linkTabIndex}>
            {p.title}
          </Link>
          <span className="bl-tarrow" aria-hidden="true">
            →
          </span>
        </Heading>
        {meta.blurb && <p className="bl-dek">{meta.blurb}</p>}
        <span className="bl-foot">
          <span className="bl-read" aria-hidden="true">
            Read Article
            <Icon name="arrow" size={14} />
          </span>
          {meta.series && <span className="bl-series">{meta.series}</span>}
        </span>
      </div>
    </article>
  );
}
