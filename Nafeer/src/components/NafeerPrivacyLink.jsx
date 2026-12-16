import Link from 'next/link';

export default function NafeerPrivacyLink({ className = 'text-fg-accent hover:underline' }) {
  return (
    <Link href="/privacy/nafeer" className={className}>
      سياسة خصوصية نفير
    </Link>
  );
}
