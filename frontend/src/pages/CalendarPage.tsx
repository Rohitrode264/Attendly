import React from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CheckSquare } from 'lucide-react';
import { AttendanceCalendarBoard } from '../components/m3/AttendanceCalendarBoard';
import { M3Button } from '../components/m3/M3Components';
import { useAuth } from '../context/AuthContext';

export const CalendarPage: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isCoordinator = user?.role === 'COORDINATOR';

  const dateParam = searchParams.get('date');
  const initialDate =
    dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : undefined;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
            Attendance Calendar
          </h1>
          <p className="text-xs sm:text-sm text-on-surface-variant mt-1 leading-relaxed">
            {isCoordinator
              ? 'Track daily class completion (marked/total), declare holidays on any day, or assign reasons to multiple classes at once'
              : 'View monthly class attendance completion and scheduled institute or class holidays'}
          </p>
        </div>

        <M3Button variant="tonal" size="sm" onClick={() => navigate('/')} className="self-start sm:self-auto">
          <CheckSquare className="w-4 h-4" />
          Classes List
        </M3Button>
      </div>

      <AttendanceCalendarBoard initialDate={initialDate} />
    </div>
  );
};
