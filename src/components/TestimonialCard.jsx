import {
  MorphingDialog,
  MorphingDialogClose,
  MorphingDialogContainer,
  MorphingDialogContent,
  MorphingDialogDescription,
  MorphingDialogTitle,
  MorphingDialogTrigger,
} from './MorphingDialog';

export default function TestimonialCard({ t }) {
  const all = [t.lead, ...(t.more || [])];

  return (
    <MorphingDialog transition={{ type: 'spring', bounce: 0.05, duration: 0.28 }} maxWidth={720}>
      {/* The card is a figure, and a figure may not be handed role="button", so
          the control is a transparent button laid over it instead. The button has
          no words of its own, which is why it needs the name the card was
          stripped of: an aria-label on the card contradicted the text it reads. */}
      <figure className="t-card">
        <blockquote className="t-body">
          <p>{`“${t.lead}”`}</p>
        </blockquote>

        <figcaption className="t-foot">
          <span className="t-name">{t.name}</span>
          <span className="t-cta" aria-hidden="true">
            Read full story →
          </span>
        </figcaption>

        <MorphingDialogTrigger as="button" className="t-open" label={`Read the full story from ${t.name}`} />
      </figure>

      <MorphingDialogContainer>
        <MorphingDialogContent className="t-dialog" label={`Testimonial from ${t.name}`}>
          <MorphingDialogClose />

          <MorphingDialogTitle as="h2" className="t-name">
            {t.name}
          </MorphingDialogTitle>

          <MorphingDialogDescription>
            <blockquote className="t-body">
              {all.map((p, i) => (
                <p key={p}>
                  {i === 0 ? '“' : ''}
                  {p}
                  {i === all.length - 1 ? '”' : ''}
                </p>
              ))}
            </blockquote>
          </MorphingDialogDescription>
        </MorphingDialogContent>
      </MorphingDialogContainer>
    </MorphingDialog>
  );
}
