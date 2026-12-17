import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [{ protocol: 'https', hostname: '**' }]
  },
  // WhatsApp's link-preview crawler can read the initial HTML before streamed
  // Next.js metadata is flushed. Force complete, blocking metadata for social
  // crawlers so og:image is present in the HTML they scrape.
  htmlLimitedBots: /(WhatsApp|facebookexternalhit|Facebot|Twitterbot|TelegramBot|Slackbot|Discordbot)/i
};

export default nextConfig;
