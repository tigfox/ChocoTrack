interface FigureProps {
  readonly file: string;
  readonly alt: string;
  readonly caption: string;
}

/** A screenshot from /docs/images with a caption. The alt text describes what is in the picture. */
export function Figure({ file, alt, caption }: FigureProps) {
  return (
    <figure>
      <img src={`/docs/images/${file}`} alt={alt} loading="lazy" />
      <figcaption>{caption}</figcaption>
    </figure>
  );
}
