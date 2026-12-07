/* The /courses listing has artwork of its own, which he supplies framed for that
   page. Spreading this onto a CourseBanner leaves every other surface on the
   plain listing banner: checkout, the dashboard cards and Keep Exploring. */
export const listingArt = (course) =>
  course.coursesBanner
    ? { src: course.coursesBanner, w: course.coursesBannerW, h: course.coursesBannerH }
    : {};

export default function CourseBanner({ course, src, loading = 'lazy', className = '', w, h }) {
  const url = src || course.banner || course.image;
  if (!url) {
    /* A newly published offering may not have artwork yet; the layout must hold
       instead of showing a broken image on the public site. */
    return <div className={`cq-art cq-art-ph${className ? ' ' + className : ''}`} role="img" aria-label={`${course.name}, artwork to be added`} />;
  }
  // Each of the three banners is a different file with a different shape, so each
  // reserves its own box: asking for the page hero's numbers with the listing
  // image asks for a frame about 2% too tall, and the image then shifts it on
  // decode.
  const width = w ?? (src ? course.pageBannerW : course.bannerW);
  const height = h ?? (src ? course.pageBannerH : course.bannerH);
  return (
    <img
      className={`cq-art${className ? ' ' + className : ''}`}
      src={url}
      alt={`${course.name}, official program banner`}
      width={width}
      height={height}
      loading={loading}
    />
  );
}
