import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata({
  title: 'رافقتك السلامة',
  description: 'وداع من نفير.',
  path: '/goodbye',
  noindex: true,
});

export default function Layout({ children }) {
  return children;
}
