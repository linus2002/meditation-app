import { describe, expect, it, vi } from 'vitest';

vi.mock('posthog-js', () => ({ default: {} }));
vi.mock('@/lib/account-scope', () => ({ personalScope: () => 'guest' }));

import { withoutLocation } from '@/lib/analytics';

describe('withoutLocation', () => {
  it('drops the IP address and GeoIP properties, and asks PostHog not to look them up', () => {
    const sent = withoutLocation({
      event: '$pageview',
      properties: {
        $ip: '203.0.113.9',
        $geoip_city_name: 'Manila',
        $current_url: 'https://s.example/home',
        $set: { $geoip_country_code: 'PH', plan: 'free' },
        $set_once: { $initial_geoip_city_name: 'Manila' },
      },
      $set: { $geoip_latitude: 14.6, name: 'x' },
    });
    expect(sent.properties).toEqual({
      $current_url: 'https://s.example/home',
      $set: { plan: 'free' },
      $set_once: {},
      $geoip_disable: true,
    });
    expect(sent.$set).toEqual({ name: 'x' });
    expect(JSON.stringify(sent)).not.toMatch(/203\.0\.113|Manila|PH|14\.6/);
  });
});
