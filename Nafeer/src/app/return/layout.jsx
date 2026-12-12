import { pageMetadata } from '@/lib/seo';

export const metadata = pageMetadata({
  title: 'أهلاً بعودتك',
  description: 'إعادة فتح حسابك في نفير.',
  path: '/return',
  noindex: true,
});

export default function Layout({ children }) {
  return children;
}
