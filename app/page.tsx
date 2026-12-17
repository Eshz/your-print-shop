import {connection} from 'next/server';
import Storefront from '@/components/storefront';
import {generationConfig} from '@/lib/generation-config';

export default async function Home() {
  await connection();
  return <Storefront showcaseEnabled aiArtworkEnabled={Boolean(generationConfig())}
    productVideoUrl={process.env.PRODUCT_VIDEO_URL}
    productVideoCaptionsUrl={process.env.PRODUCT_VIDEO_CAPTIONS_URL}
    productVideoCaptionsLang={process.env.PRODUCT_VIDEO_CAPTIONS_LANG}/>;
}
