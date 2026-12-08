import {
  ArrowDownToLine,
  Bell,
  BookOpen,
  ChartNoAxesColumn,
  Flame,
  Heart,
  HeartHandshake,
  NotebookPen,
  Sparkles,
  TimerReset,
  CalendarDays,
  ListMusic,
  SlidersHorizontal,
  Users,
  type LucideIcon,
} from 'lucide-react';

import { supportTrackEnabled } from '@/lib/support-track';

export interface Shortcut {
  href: string;
  label: string;
  /** One line under the label saying what is there, as on the Preferences rows. */
  description: string;
  icon: LucideIcon;
}

/**
 * Every screen that has no tab of its own, in one list shared by the home
 * screen's menu and the Shortcuts section of Profile, so the two never drift.
 */
export const appShortcuts: Shortcut[] = [
  {
    href: '/assessment',
    label: 'Assessment',
    description: 'A few questions, then sessions picked for how you are',
    icon: Sparkles,
  },
  {
    href: '/timer',
    label: 'Unguided timer',
    description: 'Sit for your own length, with bells at the start and end',
    icon: TimerReset,
  },
  {
    href: '/stories',
    label: 'Read-aloud stories',
    description: 'Calm stories, read to you or read yourself',
    icon: BookOpen,
  },
  {
    href: '/calendar',
    label: 'Calendar',
    description: 'Schedule sessions for a date and time, with a reminder when it’s time',
    icon: CalendarDays,
  },
  {
    href: '/rooms',
    label: 'Rooms',
    description: 'Meditate live with friends or your group, from anywhere',
    icon: Users,
  },
  {
    href: '/sound-studio',
    label: 'Sound Studio',
    description: 'Layer nature, ambient and music sounds into your own soundscape',
    icon: SlidersHorizontal,
  },
  {
    href: '/mixes',
    label: 'Mixes',
    description: 'Your own playlists of meditations and stories, played back to back',
    icon: ListMusic,
  },
  {
    href: '/favorites',
    label: 'Saved sessions',
    description: 'Everything you’ve saved, in one place',
    icon: Heart,
  },
  {
    href: '/downloads',
    label: 'Downloads',
    description: 'Sessions kept on this phone to play offline',
    icon: ArrowDownToLine,
  },
  {
    href: '/activities',
    label: 'Daily activities',
    description: 'Your streak, minutes and progress over time',
    icon: Flame,
  },
  {
    href: '/insights',
    label: 'Insights',
    description: 'Your month in plain words: mood, sleep and habits',
    icon: ChartNoAxesColumn,
  },
  {
    href: '/reflections',
    label: 'Reflections',
    description: 'Each day’s prompt and what you wrote',
    icon: NotebookPen,
  },
  {
    href: '/notifications',
    label: 'Notifications',
    description: 'Reminders and your daily inspiration',
    icon: Bell,
  },
  // Only once the track has passed clinical review and been switched on.
  ...(supportTrackEnabled
    ? [
        {
          href: '/support',
          label: 'Support during cancer',
          description: 'Gentle sessions for treatment days and after',
          icon: HeartHandshake,
        },
      ]
    : []),
];
