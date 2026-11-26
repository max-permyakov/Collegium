import { useEffect, useState } from 'react';
import { adminWord404Api } from '../../services/api';
import { Card, CardHeader, CardTitle, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Badge } from '../../components/ui/Badge';
import { notifySuccess, notifyFailure } from '../../utils/notify';
import type { Word404WordDto, Word404AdminStatsDto } from '../../types';

export function Word404Tab() {
  const [words, setWords] = useState<Word404WordDto[]>([]);
  const [stats, setStats] = useState<Word404AdminStatsDto | null>(null);
  const [filterLength, setFilterLength] = useState<number | undefined>(undefined);
  const [loading, setLoading] = useState(true);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Word404WordDto | null>(null);
  const [wordText, setWordText] = useState('');
  const [isActive, setIsActive] = useState(true);
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const [wordsRes, statsRes] = await Promise.all([
        adminWord404Api.list(filterLength),
        adminWord404Api.getStats(),
      ]);
      setWords(wordsRes.data || []);
      setStats(statsRes.data || null);
    } catch {
      setError('Не удалось загрузить слова');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [filterLength]);

  const resetForm = () => {
    setWordText('');
    setIsActive(true);
    setError('');
    setShowForm(false);
    setEditing(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      if (editing) {
        await adminWord404Api.update(editing.id, { word: wordText.trim() || null, isActive });
        notifySuccess('Слово обновлено');
      } else {
        await adminWord404Api.create({ word: wordText.trim(), isActive });
        notifySuccess('Слово добавлено');
      }
      resetForm();
      load();
    } catch (err) {
      notifyFailure(err, 'Ошибка сохранения');
      setError('Ошибка сохранения');
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm('Деактивировать слово? Если по нему уже играли, оно будет скрыто.')) return;
    try {
      await adminWord404Api.delete(id);
      notifySuccess('Слово деактивировано');
      load();
    } catch (err) {
      notifyFailure(err, 'Ошибка удаления');
    }
  };

  const handleToggle = async (item: Word404WordDto) => {
    try {
      await adminWord404Api.update(item.id, { isActive: !item.isActive });
      notifySuccess(item.isActive ? 'Слово скрыто' : 'Слово активировано');
      load();
    } catch (err) {
      notifyFailure(err, 'Ошибка');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-dark-text">404: Word Not Found — слова</h2>
          {stats && (
            <p className="text-sm text-dark-textMuted">
              Всего: {stats.totalWords} · Активных: {stats.activeWords}
              {Object.entries(stats.activePerLength).map(([len, count]) => (
                <span key={len} className="ml-2">· {len} б.: {count}</span>
              ))}
            </p>
          )}
        </div>
        <Button onClick={() => { setShowForm(true); setEditing(null); setWordText(''); setIsActive(true); setError(''); }}>
          + Слово
        </Button>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm">{error}</div>
      )}

      {/* Filter tabs */}
      <div className="flex gap-1.5">
        {[undefined, 4, 5, 6].map((l) => (
          <button
            key={String(l)}
            type="button"
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              filterLength === l ? 'bg-primary-500/20 text-primary-300 border border-primary-500/30' : 'bg-dark-surfaced/30 text-dark-textMuted'
            }`}
            onClick={() => setFilterLength(l)}
          >
            {l === undefined ? 'Все' : `${l} буквы`}
          </button>
        ))}
      </div>

      {/* Create/Edit form */}
      {(showForm || editing) && (
        <Card variant="hover">
          <CardHeader>
            <CardTitle>{editing ? 'Редактировать слово' : 'Добавить слово'}</CardTitle>
          </CardHeader>
          <form onSubmit={handleSubmit} className="p-4 space-y-4">
            <Input
              label="Слово (русские буквы, 4-6 символов)"
              value={wordText}
              onChange={(e) => setWordText(e.target.value.toUpperCase())}
              placeholder="СЛОВО"
              required
              maxLength={6}
            />
            <label className="flex items-center gap-2 text-sm font-medium text-dark-text cursor-pointer select-none">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(e) => setIsActive(e.target.checked)}
                className="w-4 h-4 accent-primary-500"
              />
              Активно
            </label>
            <div className="flex gap-2">
              <Button type="submit" className="flex-1">{editing ? 'Сохранить' : 'Добавить'}</Button>
              <Button type="button" variant="secondary" onClick={resetForm}>Отмена</Button>
            </div>
          </form>
        </Card>
      )}

      {/* Word list */}
      {loading ? (
        <div className="space-y-2">{[...Array(5)].map((_, i) => <div key={i} className="skeleton h-12" />)}</div>
      ) : words.length === 0 ? (
        <Card variant="hover" className="text-center py-8">
          <p className="text-dark-textMuted mb-3">Нет слов для отображения</p>
          <Button onClick={() => { setShowForm(true); setEditing(null); setWordText(''); setIsActive(true); }}>
            Добавить первое слово
          </Button>
        </Card>
      ) : (
        <div className="space-y-2">
          {words.map((item) => (
            <Card key={item.id} variant="hover">
              <CardContent className="p-3 sm:p-4">
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span className="text-xl font-bold text-dark-text font-mono tracking-widest">{item.word}</span>
                    <Badge variant={item.isActive ? 'success' : 'default'}>
                      {item.isActive ? 'Активно' : 'Скрыто'}
                    </Badge>
                    <Badge variant="primary">{item.length} б.</Badge>
                  </div>
                  <div className="flex items-center gap-3 text-sm text-dark-textMuted">
                    <span>Попыток: {item.totalRounds}</span>
                    <span>Отгадано: {item.solvedRounds}</span>
                    <div className="flex gap-1">
                      <Button variant="ghost" size="sm" onClick={() => {
                        setEditing(item);
                        setWordText(item.word);
                        setIsActive(item.isActive);
                        setShowForm(false);
                        setError('');
                      }}>✏️</Button>
                      <Button variant="ghost" size="sm" onClick={() => handleToggle(item)}>
                        {item.isActive ? '🙈' : '👁️'}
                      </Button>
                      <Button variant="danger" size="sm" onClick={() => handleDelete(item.id)}>🗑️</Button>
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}