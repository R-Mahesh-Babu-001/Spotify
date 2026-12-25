import {
  AdminPanel,
  Analytics,
  Campaign,
  Carousel,
  Dashboard,
  Disc3,
  Flag,
  type IconType,
  Mic,
  MusicNote,
  Queue,
  Settings,
  Users,
} from '@/components/ui/icons';
import type { Role } from './access';

export type Destination = {
  to: string;
  label: string;
  icon: IconType;
  role: Role;
  end?: boolean;
};

/** The bottom bar on phones, around the upload button. */
export const main: Destination[] = [
  {
    to: '/admin',
    label: 'Dashboard',
    icon: Dashboard,
    role: 'viewer',
    end: true,
  },
  { to: '/admin/songs', label: 'Songs', icon: MusicNote, role: 'viewer' },
  { to: '/admin/users', label: 'Users', icon: Users, role: 'editor' },
];

/** The More page on phones, and the rest of the sidebar on desktop. */
export const groups: { title: string; items: Destination[] }[] = [
  {
    title: 'Content & Curation',
    items: [
      {
        to: '/admin/home',
        label: 'Home Manager',
        icon: Carousel,
        role: 'viewer',
      },
      {
        to: '/admin/catalog/artists',
        label: 'Artists',
        icon: Mic,
        role: 'viewer',
      },
      {
        to: '/admin/catalog/albums',
        label: 'Albums & Genres',
        icon: Disc3,
        role: 'viewer',
      },
      {
        to: '/admin/playlists',
        label: 'Playlists',
        icon: Queue,
        role: 'viewer',
      },
    ],
  },
  {
    title: 'Insights & Growth',
    items: [
      {
        to: '/admin/analytics',
        label: 'Analytics',
        icon: Analytics,
        role: 'viewer',
      },
      {
        to: '/admin/notifications',
        label: 'Notifications',
        icon: Campaign,
        role: 'editor',
      },
    ],
  },
  {
    title: 'Community & Support',
    items: [
      {
        to: '/admin/requests',
        label: 'Requests & Reports',
        icon: Flag,
        role: 'editor',
      },
    ],
  },
  {
    title: 'System & Access',
    items: [
      {
        to: '/admin/roles',
        label: 'Admins & Roles',
        icon: AdminPanel,
        role: 'owner',
      },
      {
        to: '/admin/settings',
        label: 'Settings',
        icon: Settings,
        role: 'owner',
      },
    ],
  },
];
