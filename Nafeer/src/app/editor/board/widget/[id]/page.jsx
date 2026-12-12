import WidgetWorkshop from '@/components/together/WidgetWorkshop';

// A widget written in Nafeer for a board need (docs/together.md C5).
export default async function WidgetWorkshopRoute({ params }) {
  const { id } = await params;
  return <WidgetWorkshop needId={id} />;
}
