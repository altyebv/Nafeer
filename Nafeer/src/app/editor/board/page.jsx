import BoardPage from '@/components/together/BoardPage';

// «اللوحة» — needs between teams and bridges between subjects
// (docs/together.md C3). Read once when opened (/api/board); no live updates.
export default function BoardRoute() {
  return <BoardPage />;
}
