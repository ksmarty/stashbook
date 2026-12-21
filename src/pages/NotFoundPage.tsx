import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { EmptyState } from '../components/EmptyState';

export function NotFoundPage() {
  return (
    <div className="page">
      <EmptyState
        icon={<Compass size={30} />}
        title="Page not found"
        actions={
          <>
            <Link to="/" className="btn btn-primary">
              Search
            </Link>
            <Link to="/journal" className="btn btn-secondary">
              Journal
            </Link>
          </>
        }
      />
    </div>
  );
}
