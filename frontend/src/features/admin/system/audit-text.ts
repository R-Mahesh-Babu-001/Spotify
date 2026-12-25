import type { Schemas } from '../use-admin';

type Entry = Schemas['AuditOut'];

const verbs: Record<string, string> = {
  uploaded: 'uploaded',
  published: 'published',
  hidden: 'hid',
  updated: 'edited',
  deleted: 'deleted',
  created: 'created',
  merged: 'merged others into',
  audio_replaced: 'replaced the audio of',
  retried: 'prepared again',
  sent: 'sent',
  scheduled: 'scheduled',
  cancelled: 'cancelled',
  blocked: 'blocked',
  unblocked: 'unblocked',
  invited: 'invited',
  message_sent: 'sent a message to',
  password_reset_sent: 'sent a password reset to',
  role_changed: 'changed the role of',
  reordered: 'reordered',
  section_updated: 'edited the section',
  removed: 'removed',
};

const areas: Record<string, string> = {
  song: 'Catalog',
  artist: 'Catalog',
  album: 'Catalog',
  genre: 'Catalog',
  playlist: 'Playlists',
  home: 'Home',
  banner: 'Home',
  notification: 'Notifications',
  request: 'Requests',
  user: 'Users',
  settings: 'Settings',
};

/** One line of the activity log: who did what to which thing. */
export function describeEntry({ action, target_name, details }: Entry) {
  const [noun = '', verb = ''] = action.split('.');
  const isTeam = ['user.invited', 'user.role_changed'].includes(action);
  const role =
    isTeam && typeof details?.role === 'string'
      ? details.role
      : isTeam && typeof details?.to === 'string'
        ? details.to
        : null;
  return {
    verb: verbs[verb] ?? verb.replaceAll('_', ' '),
    target:
      target_name ??
      {
        home: 'the Home sections',
        settings: 'the settings',
        banner: 'the banner',
      }[noun] ??
      `a ${noun}`,
    end: role ? `${verb === 'invited' ? 'as' : 'to'} ${role[0]?.toUpperCase() ?? ''}${role.slice(1)}` : '',
    area: isTeam ? 'Team' : (areas[noun] ?? 'Admin'),
  };
}
