/** The wide picture on top of Home, and its preview in Home Manager. */
export function BannerCard({ title, image }: { title: string; image: string }) {
  return (
    <span className="relative block h-32 overflow-hidden rounded-panel border border-raised bg-raised tablet:h-44">
      <img src={image} alt="" className="size-full object-cover" />
      <span className="absolute inset-0 flex flex-col justify-end bg-linear-to-t from-stage via-stage/40 to-transparent p-3">
        <span className="text-label-sm font-semibold text-accent">FEATURED PREMIERE</span>
        <span className="line-clamp-2 text-title-md leading-tight">{title}</span>
      </span>
    </span>
  );
}
