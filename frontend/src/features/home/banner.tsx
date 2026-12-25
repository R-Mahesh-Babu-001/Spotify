import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { BannerCard } from '@/components/music/banner-card';
import { api, unwrap } from '@/lib/api/client';

/** Only there when the team set one in Home Manager. Home works without it, so problems stay silent. */
export function HomeBanner() {
  const { data } = useQuery({
    queryKey: ['home', 'banner'],
    queryFn: async () => (await unwrap(api.GET('/api/v1/home/banner'))) ?? null,
  });
  if (!data) return null;
  const card = <BannerCard title={data.title} image={data.image} />;
  return data.playlist_id ? (
    <Link to={`/playlist/${data.playlist_id}`} className="block rounded-panel transition active:scale-[0.99]">
      {card}
    </Link>
  ) : (
    card
  );
}
