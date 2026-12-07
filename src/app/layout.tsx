import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';

import { AccountGate } from '@/components/layout/account-gate';
import { Analytics } from '@/components/layout/analytics';
import { CloudSync } from '@/components/layout/cloud-sync';
import { StageGate } from '@/components/layout/stage-gate';
import { HardwareBack } from '@/components/layout/hardware-back';
import { LaunchSplash } from '@/components/layout/launch-splash';
import { NavigationTracker } from '@/components/layout/navigation-tracker';
import { UndoProvider } from '@/components/layout/undo-toast';
import { LiveContent } from '@/components/layout/live-content';
import { ReminderScheduler } from '@/components/layout/reminder-scheduler';
import { ServiceWorkerRegistrar } from '@/components/layout/service-worker';
import { SystemBars } from '@/components/layout/system-bars';
import { LAUNCH_SPLASH_SCRIPT } from '@/lib/launch-splash';
import { AppProvider } from '@/providers/app-provider';
import { AudioProvider } from '@/providers/audio-provider';
import { SoundStudioProvider } from '@/providers/sound-studio-provider';

import './globals.css';

/*
 * Poppins, shipped in the repo (src/assets/fonts, SIL Open Font License)
 * rather than fetched from Google Fonts at build time, so a build or the dev
 * server never fails on a network that cannot reach fonts.gstatic.com.
 */
const poppins = localFont({
  src: [
    { path: '../assets/fonts/poppins-latin-300-normal.woff2', weight: '300', style: 'normal' },
    { path: '../assets/fonts/poppins-latin-400-normal.woff2', weight: '400', style: 'normal' },
    { path: '../assets/fonts/poppins-latin-500-normal.woff2', weight: '500', style: 'normal' },
    { path: '../assets/fonts/poppins-latin-600-normal.woff2', weight: '600', style: 'normal' },
    { path: '../assets/fonts/poppins-latin-700-normal.woff2', weight: '700', style: 'normal' },
  ],
  variable: '--font-poppins',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Serenity — Calm, one breath at a time',
  description:
    'A meditation and mindfulness companion: daily activities, guided sessions, sleep content and progress tracking.',
  applicationName: 'Serenity',
  manifest: '/manifest.webmanifest',
  // Lets iOS treat an added-to-home-screen instance as a standalone app.
  appleWebApp: {
    capable: true,
    title: 'Serenity',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: [
      { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: '#000000',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

/*
 * Applies the stored palette before the first paint.
 *
 * AppProvider also does this, but only after hydration — which is too late: a
 * light-mode reader would watch the dark canvas paint and then flip. Reading
 * the phone's own key (see lib/account-scope) from a blocking inline script is the only way to
 * have the right colours on the very first frame. It is deliberately tiny and
 * swallows its own errors, since storage can be unavailable.
 */
const themeScript = `try{var s=JSON.parse(localStorage.getItem('serenity.device.v1')||'null')||(JSON.parse(localStorage.getItem('serenity.state.v1')||'{}')||{}).settings;var l=s&&s.lightMode;document.documentElement.dataset.theme=l?'light':'dark';if(l){var m=document.querySelector('meta[name="theme-color"]');if(m)m.setAttribute('content','#FFFFFF');}}catch(e){}`;

/*
 * Tracks whether the reader is moving with keys, so focus rings show for
 * keyboard and switch users but never linger on something that was tapped.
 * Tab or an arrow turns the rings on; any pointer press turns them off.
 */
const inputScript = `(function(){var d=document.documentElement;document.addEventListener('keydown',function(e){var k=typeof e.key==='string'?e.key:'';if(k==='Tab'||k.indexOf('Arrow')===0)d.setAttribute('data-keyboard','');},true);document.addEventListener('pointerdown',function(){d.removeAttribute('data-keyboard');},true);})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The theme script below may switch `data-theme` to light before React
    // loads, so that one attribute is expected to differ from the server's.
    <html lang="en" className={poppins.variable} data-theme="dark" suppressHydrationWarning>
      <head>
        {/* Artwork streams from Sanity: open that connection before the first image asks. */}
        <link rel="preconnect" href="https://cdn.sanity.io" />
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        <script dangerouslySetInnerHTML={{ __html: inputScript }} />
        {/* Decides, before the first paint, whether the launch animation plays. */}
        <script dangerouslySetInnerHTML={{ __html: LAUNCH_SPLASH_SCRIPT }} />
      </head>
      <body className="bg-canvas font-sans text-ink antialiased">
        <AppProvider>
          <AudioProvider>
            {/* Above every screen, so a soundscape plays on as the reader moves around. */}
            <SoundStudioProvider>
              <UndoProvider>
                <StageGate>
                  <AccountGate>
                    <LiveContent>{children}</LiveContent>
                  </AccountGate>
                </StageGate>
              </UndoProvider>
            </SoundStudioProvider>
            <NavigationTracker />
            <HardwareBack />
            <SystemBars />
            <ServiceWorkerRegistrar />
            <LaunchSplash />
            <ReminderScheduler />
            <Analytics />
            <CloudSync />
          </AudioProvider>
        </AppProvider>
      </body>
    </html>
  );
}
