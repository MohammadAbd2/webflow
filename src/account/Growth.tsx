import Progress from '../components/Progress';
import Stat from '../components/Stat';
import { Activity, CheckCheck, Target, Zap } from 'lucide-react';

// Show an employee’s completed work and contribution progress.
export function Growth({ authUser, tasks = [] }: { authUser?: any; tasks?: any[] }) {
  const done = tasks.filter((task) => task.status === 'Done');
  const xp = authUser?.experience_points || 0;
  const level = authUser?.level || 1;
  const nextLevel = level * 100;
  const currentLevelXp = xp % 100;
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const reward = { Simple: 10, Standard: 20, Complex: 35 };
  const earnedThisMonth = done
    .filter((task) => task.completedAt && new Date(task.completedAt) >= monthStart)
    .reduce((sum, task) => sum + (reward[task.complexity] || 15), 0);
  const dated = done.filter((task) => task.due && task.due !== 'TBD' && task.completedAt);
  const onTime = dated.length
    ? Math.round(
        (dated.filter((task) => new Date(task.completedAt) <= new Date(`${task.due}T23:59:59`)).length *
          100) /
          dated.length,
      )
    : null;
  return (
    <>
      <div className="welcome-row">
        <div>
          <div className="eyebrow">
            <span className="eyebrow-dot" /> CONTRIBUTOR PROFILE
          </div>
          <h1>Your growth</h1>
          <p className="lead">Your progress is based on completed work and earned experience.</p>
        </div>
        <span className="level-chip">
          <Zap size={15} /> Level {level} · Contributor
        </span>
      </div>
      <div className="growth-hero">
        <div className="growth-level">
          <span>YOUR LEVEL</span>
          <b>{String(level).padStart(2, '0')}</b>
          <small>Contributor</small>
        </div>
        <div className="growth-progress">
          <h2>
            {xp ? 'You are building momentum.' : 'Your growth starts with your first completed task.'}
          </h2>
          <p>
            {100 - currentLevelXp} XP to reach Level {level + 1}.
          </p>
          <Progress value={currentLevelXp} />
          <div>
            <span>{xp} XP total</span>
            <span>
              {nextLevel} XP · Level {level + 1}
            </span>
          </div>
        </div>
        <div className="growth-badge">
          <span>✦</span>
          <b>{done.length} tasks completed</b>
          <small>{earnedThisMonth} XP earned this month</small>
        </div>
      </div>
      <div className="stats-grid">
        <Stat
          icon={CheckCheck}
          tint="mint"
          label="Tasks solved"
          value={String(done.length)}
          trend="Completed assigned tasks"
        />
        <Stat
          icon={Target}
          tint="violet"
          label="Complex tasks"
          value={String(done.filter((task) => task.complexity === 'Complex').length)}
          trend="Completed complex tasks"
        />
        <Stat
          icon={Zap}
          tint="amber"
          label="Experience points"
          value={String(xp)}
          trend={`+${earnedThisMonth} this month`}
        />
        <Stat
          icon={Activity}
          tint="blue"
          label="On-time completion"
          value={onTime === null ? '—' : `${onTime}%`}
          trend={
            dated.length ? 'Based on tasks with due dates' : 'No completed tasks with due dates yet'
          }
        />
      </div>
      <div className="panel level-guide">
        <h2>How contributor levels work</h2>
        <p>
          Every completed task earns experience based on its complexity. Complex work is matched with
          higher-level contributors; your project owner can always review assignments.
        </p>
      </div>
    </>
  );
}
