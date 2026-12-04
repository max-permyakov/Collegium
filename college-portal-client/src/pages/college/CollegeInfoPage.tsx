import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { collegeInfoApi, adminApi } from '../../services/api';
import { notifyFailure, notifySuccess } from '../../utils/notify';
import { Card, CardContent } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { Badge } from '../../components/ui/Badge';
import { Input } from '../../components/ui/Input';
import { Avatar } from '../../components/ui/Avatar';
import { Lightbox } from '../../components/ui/Lightbox';
import { useAuth } from '../../context/AuthContext';
import type { CollegeCatalog, CollegeFreeAudiences } from '../../types';
import { FunLoader } from '../../components/ambient/FunLoader';
import { COLLEGE } from '../../components/ambient/loadPhrases';
import { formatMoscowDate, formatMoscowDateTime } from '../../utils/datetime';
import { TeacherReviewsModal, TeacherStars } from './TeacherReviewsModal';

type SearchType = 'group' | 'teacher' | 'audience';
type Tab = 'schedule' | 'teachers' | 'groups' | 'audiences' | 'free';

const getError = (err: unknown) => {
  const e = err as { response?: { data?: { message?: string } } };
  return e.response?.data?.message || 'Произошла ошибка';
};

const typeLabels: Record<SearchType, string> = {
  group: 'Группа',
  teacher: 'Преподаватель',
  audience: 'Аудитория',
};

const formatTime = (value: string) => (value ? value.slice(0, 5) : '');

export function CollegeInfoPage() {
  const { hasPermission } = useAuth();
  const queryClient = useQueryClient();
  const isAdmin = hasPermission('CollegeInfoManage');

  const [tab, setTab] = useState<Tab>('schedule');
  const [searchType, setSearchType] = useState<SearchType>('group');
  const [query, setQuery] = useState('');
  const [date, setDate] = useState('');
  const [result, setResult] = useState<Awaited<ReturnType<typeof collegeInfoApi.searchSchedule>>['data'] | null>(null);
  const [searchError, setSearchError] = useState('');
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  const [teacherFilter, setTeacherFilter] = useState('');
  const [reviewTeacherId, setReviewTeacherId] = useState<string | null>(null);
  const [groupFilter, setGroupFilter] = useState('');
  const [audienceFilter, setAudienceFilter] = useState('');
  const [freeDate, setFreeDate] = useState('');
  const [actionMessage, setActionMessage] = useState('');

  const { data: catalog } = useQuery<CollegeCatalog>({
    queryKey: ['college-catalog'],
    queryFn: async () => (await collegeInfoApi.getCatalog()).data,
    staleTime: 60 * 60 * 1000,
  });

  const { data: teachers, isLoading: teachersLoading } = useQuery({
    queryKey: ['college-teachers'],
    queryFn: async () => (await collegeInfoApi.getTeachers()).data,
  });
  const reviewTeacher = teachers?.find((teacher) => teacher.id === reviewTeacherId);

  const {
    data: freeAudiences,
    isLoading: freeLoading,
    isFetching: freeFetching,
    refetch: refetchFreeAudiences,
  } = useQuery<CollegeFreeAudiences>({
    queryKey: ['college-free-audiences', freeDate],
    queryFn: async () => (await collegeInfoApi.getFreeAudiences(freeDate || undefined)).data,
    enabled: tab === 'free',
  });

  const searchMutation = useMutation({
    mutationFn: () => collegeInfoApi.searchSchedule(searchType, query, date || undefined),
    onSuccess: (res) => {
      setResult(res.data);
      setSearchError('');
    },
    onError: (err) => {
      setResult(null);
      setSearchError(getError(err));
    },
  });

  const refreshTeachersMutation = useMutation({
    mutationFn: () => adminApi.refreshCollegeTeachers(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['college-teachers'] });
      setActionMessage('Список преподавателей обновлён');
      notifySuccess('Список преподавателей обновлён');
    },
    onError: (err) => {
      setActionMessage(`Ошибка: ${getError(err)}`);
      notifyFailure(err, 'Не удалось обновить список преподавателей');
    },
  });

  const refreshFreeMutation = useMutation({
    mutationFn: () => adminApi.refreshCollegeFreeAudiences(freeDate || undefined),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['college-free-audiences'] });
      setActionMessage('Свободные аудитории пересчитаны');
      notifySuccess('Свободные аудитории пересчитаны');
    },
    onError: (err) => {
      setActionMessage(`Ошибка: ${getError(err)}`);
      notifyFailure(err, 'Не удалось рассчитать свободные аудитории');
    },
  });

  const options = useMemo(() => {
    if (!catalog) return [];
    if (searchType === 'group') return catalog.groups;
    if (searchType === 'teacher') return catalog.teachers;
    return catalog.audiences;
  }, [catalog, searchType]);

  const filteredTeachers = useMemo(() => {
    if (!teachers) return [];
    const q = teacherFilter.trim().toLowerCase();
    if (!q) return teachers;
    return teachers.filter(
      (t) =>
        t.fullName.toLowerCase().includes(q) ||
        (t.position ?? '').toLowerCase().includes(q) ||
        t.disciplines.some((d) => d.toLowerCase().includes(q))
    );
  }, [teachers, teacherFilter]);

  const filteredGroups = useMemo(() => {
    const q = groupFilter.trim().toLowerCase();
    const groups = catalog?.groups ?? [];
    return q ? groups.filter((g) => g.toLowerCase().includes(q)) : groups;
  }, [catalog, groupFilter]);

  const filteredAudiences = useMemo(() => {
    const q = audienceFilter.trim().toLowerCase();
    const audiences = catalog?.audiences ?? [];
    return q ? audiences.filter((a) => a.toLowerCase().includes(q)) : audiences;
  }, [catalog, audienceFilter]);

  const handleSearch = (e?: React.FormEvent) => {
    e?.preventDefault();
    setSearchError('');
    if (!query.trim()) {
      setSearchError('Введите запрос для поиска');
      return;
    }
    searchMutation.mutate();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-dark-text">Информация о колледже</h1>
          <p className="text-dark-textMuted">Расписание, справочники и свободные аудитории</p>
        </div>
        <div className="flex items-center gap-2">
          <Link to="/college-info/constants" className="btn btn-secondary px-4 py-2">Постоянные величины</Link>
          <Link to="/college-info/map" className="btn btn-secondary px-4 py-2">Карта колледжа</Link>
        </div>
      </div>

      <div className="flex gap-2 rounded-xl bg-dark-border/40 p-1 w-fit max-w-full flex-wrap">
        {([
          ['schedule', 'Расписание'],
          ['teachers', 'Преподаватели'],
          ['groups', 'Группы'],
          ['audiences', 'Аудитории'],
          ['free', 'Свободные аудитории'],
        ] as const).map(([value, label]) => (
          <button
            key={value}
            aria-pressed={tab === value} onClick={() => setTab(value)}
            className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${tab === value ? 'bg-primary-500/20 text-primary-400' : 'text-dark-textMuted hover:text-dark-text'}`}
          >
            {label}
          </button>
        ))}
      </div>

      {actionMessage && (
        <div className="p-3 rounded-xl bg-primary-500/10 border border-primary-500/20 text-primary-400 text-sm flex items-center justify-between">
          <span>{actionMessage}</span>
          <Button variant="ghost" size="sm" onClick={() => setActionMessage('')}>✕</Button>
        </div>
      )}

      {tab === 'schedule' && (
        <>
          <Card variant="hover">
            <form onSubmit={handleSearch} className="p-4 sm:p-6 space-y-4">
              <div className="grid gap-4 sm:grid-cols-4">
                <div>
                  <label className="block text-sm font-medium text-dark-text mb-1">Тип поиска</label>
                  <select
                    value={searchType}
                    onChange={(e) => { setSearchType(e.target.value as SearchType); setResult(null); }}
                    className="w-full rounded-xl bg-dark-surface border border-dark-border px-3 py-2.5 text-sm text-dark-text focus:outline-none focus:border-primary-500"
                  >
                    <option value="group">Группа</option>
                    <option value="teacher">Преподаватель</option>
                    <option value="audience">Аудитория</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <Input
                    label={typeLabels[searchType]}
                    list="college-catalog-options"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={searchType === 'group' ? 'Например, 11-Пр' : searchType === 'teacher' ? 'Например, Иванов' : 'Например, 22'}
                  />
                  <datalist id="college-catalog-options">
                    {options.map((o) => <option key={o} value={o} />)}
                  </datalist>
                </div>
                <div>
                  <Input
                    label="Дата"
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </div>
              </div>
              <div className="flex gap-2">
                <Button type="submit" loading={searchMutation.isPending}>Найти</Button>
                {query && (
                  <Button type="button" variant="secondary" onClick={() => { setQuery(''); setResult(null); }}>
                    Сбросить
                  </Button>
                )}
              </div>
            </form>
          </Card>

          {searchError && (
            <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm flex items-center justify-between">
              <span>{searchError}</span>
              <Button variant="ghost" size="sm" onClick={() => setSearchError('')}>✕</Button>
            </div>
          )}

          {result && (
            <Card>
              <CardContent className="p-4 sm:p-6">
                {result.lessons.length === 0 ? (
                  <p className="text-dark-textMuted text-center py-8">На выбранную дату занятий нет</p>
                ) : (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between flex-wrap gap-2 mb-3">
                      <h2 className="text-lg font-semibold text-dark-text">
                        {typeLabels[result.type as SearchType]}: <span className="text-primary-400">{result.query}</span>
                      </h2>
                      <Badge variant="info">{result.date}</Badge>
                    </div>
                    {result.lessons.map((lesson, i) => (
                      <div
                        key={i}
                        className="flex flex-col sm:flex-row sm:items-center gap-2 rounded-xl border border-dark-border bg-dark-surface p-3"
                      >
                        <div className="flex items-center gap-3 sm:w-44 sm:flex-shrink-0">
                          <span className="text-primary-400 font-semibold">{formatTime(lesson.startTime)}</span>
                          <span className="text-dark-textMuted">–</span>
                          <span className="text-dark-textMuted">{formatTime(lesson.endTime)}</span>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-dark-text">{lesson.name}</p>
                          <p className="text-xs text-dark-textMuted">
                            {lesson.teacherName ?? '—'}
                            {lesson.audience ? ` • ${lesson.audience}` : ''}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </>
      )}

      {tab === 'teachers' && (
        <>
          {isAdmin && (
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-xs text-dark-textMuted">Данные загружаются с сайта колледжа (gosuslugi)</p>
              <Button size="sm" variant="secondary" loading={refreshTeachersMutation.isPending} onClick={() => refreshTeachersMutation.mutate()}>
                Обновить список
              </Button>
            </div>
          )}
          <Input
            value={teacherFilter}
            onChange={(e) => setTeacherFilter(e.target.value)}
            placeholder="Поиск по имени, должности или дисциплине"
          />
          {teachersLoading ? (
            <FunLoader compact pool={COLLEGE} label="Загрузка преподавателей" />
          ) : filteredTeachers.length > 0 ? (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {filteredTeachers.map((teacher) => (
                <Card key={teacher.id} variant="hover" className="flex flex-col">
                  <CardContent className="p-4 flex flex-col gap-3 h-full">
                    <div className="flex items-start gap-3">
                      <Avatar
                        src={teacher.photoUrl || undefined}
                        name={teacher.fullName}
                        size="lg"
                        className="rounded-2xl"
                        onImageClick={() => teacher.photoUrl && setPreviewImage(teacher.photoUrl)}
                      />
                      <div className="flex-1 min-w-0">
                        <h3 className="font-semibold text-dark-text">{teacher.fullName}</h3>
                        {teacher.position && <p className="text-xs text-dark-textMuted">{teacher.position}</p>}
                      </div>
                    </div>
                    {teacher.disciplines.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {teacher.disciplines.slice(0, 8).map((d) => (
                          <Badge key={d} variant="primary">{d}</Badge>
                        ))}
                        {teacher.disciplines.length > 8 && (
                          <Badge variant="default">+{teacher.disciplines.length - 8}</Badge>
                        )}
                      </div>
                    )}
                    <div className="mt-auto space-y-1 text-sm">
                      {teacher.phone && <a className="block text-primary-400 hover:underline" href={`tel:${teacher.phone}`}>📞 {teacher.phone}</a>}
                      {teacher.email && <a className="block text-primary-400 hover:underline truncate" href={`mailto:${teacher.email}`}>{teacher.email}</a>}
                      {teacher.pageUrl && (
                        <a className="block text-dark-textMuted hover:text-primary-400 text-xs" href={teacher.pageUrl} target="_blank" rel="noreferrer">
                          Профиль на сайте колледжа ↗
                        </a>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-dark-border pt-3">
                      <TeacherStars rating={teacher.rating} />
                      <Button size="sm" variant="secondary"
                        aria-label={`Отзывы о преподавателе ${teacher.fullName} (${teacher.reviewCount})`}
                        onClick={() => setReviewTeacherId(teacher.id)}>
                        Отзывы ({teacher.reviewCount})
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : (
            <Card variant="hover" className="text-center py-12">
              <p className="text-dark-textMuted mb-4">Преподаватели не найдены</p>
              {isAdmin && <Button onClick={() => refreshTeachersMutation.mutate()}>Загрузить список</Button>}
            </Card>
          )}
          <p className="text-xs text-dark-textMuted">
            Список взят с официального сайта колледжа. Набор дисциплин определяется по расписанию kkepik.
          </p>
          {reviewTeacher && <TeacherReviewsModal key={reviewTeacher.id} teacher={reviewTeacher} onClose={() => setReviewTeacherId(null)} />}
        </>
      )}

      {tab === 'groups' && (
        <>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-xs text-dark-textMuted">
              Всего групп: {catalog?.groups.length ?? 0}
            </p>
          </div>
          <Input
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value)}
            placeholder="Поиск группы"
          />
          {filteredGroups.length > 0 ? (
            <Card>
              <CardContent className="p-4 sm:p-6 flex flex-wrap gap-2">
                {filteredGroups.map((group) => (
                  <Badge key={group} variant="primary">{group}</Badge>
                ))}
              </CardContent>
            </Card>
          ) : (
            <Card variant="hover" className="text-center py-12">
              <p className="text-dark-textMuted">Группы не найдены</p>
            </Card>
          )}
          <p className="text-xs text-dark-textMuted">
            Справочник групп взят из расписания kkepik.
          </p>
        </>
      )}

      {tab === 'audiences' && (
        <>
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <p className="text-xs text-dark-textMuted">
              Всего аудиторий: {catalog?.audiences.length ?? 0}
            </p>
            <Link to="/college-info/map">
              <Button size="sm" variant="secondary">Показать на карте</Button>
            </Link>
          </div>
          <Input
            value={audienceFilter}
            onChange={(e) => setAudienceFilter(e.target.value)}
            placeholder="Поиск аудитории"
          />
          {filteredAudiences.length > 0 ? (
            <Card>
              <CardContent className="p-4 sm:p-6 flex flex-wrap gap-2">
                {filteredAudiences.map((audience) => (
                  <Badge key={audience} variant="info">{audience}</Badge>
                ))}
              </CardContent>
            </Card>
          ) : (
            <Card variant="hover" className="text-center py-12">
              <p className="text-dark-textMuted">Аудитории не найдены</p>
            </Card>
          )}
          <p className="text-xs text-dark-textMuted">
            Справочник аудиторий взят из расписания kkepik.
          </p>
        </>
      )}

      {tab === 'free' && (
        <>
          <Card>
            <CardContent className="p-4 sm:p-6 space-y-4">
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-full sm:w-48">
                  <Input
                    label="Дата"
                    type="date"
                    value={freeDate}
                    onChange={(e) => setFreeDate(e.target.value)}
                  />
                </div>
                <Button
                  variant="secondary"
                  size="sm"
                  loading={freeFetching}
                  onClick={() => refetchFreeAudiences()}
                >
                  Обновить
                </Button>
                {isAdmin && (
                  <Button
                    size="sm"
                    loading={refreshFreeMutation.isPending}
                    onClick={() => refreshFreeMutation.mutate()}
                  >
                    Пересчитать
                  </Button>
                )}
              </div>
              <p className="text-xs text-dark-textMuted">
                Свободные аудитории рассчитываются по расписанию всех групп. Автоматический
                расчёт выполняется ежедневно в 18:00 по московскому времени на следующий день.
              </p>
            </CardContent>
          </Card>

          {freeLoading ? (
            <FunLoader compact pool={COLLEGE} label="Загрузка свободных аудиторий" />
          ) : !freeAudiences ||
                (freeAudiences.freeAudiences.length === 0 &&
                  freeAudiences.occupiedAudiences.length === 0) ? (
            <Card variant="hover" className="text-center py-12">
              <p className="text-dark-textMuted">
                Данных за выбранную дату пока нет. Расчёт появится после автоматического
                обновления в 18:00.
              </p>
            </Card>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {freeAudiences.date && (
                  <Badge variant="info">
                    {formatMoscowDate(freeAudiences.date, {
                      day: '2-digit',
                      month: 'long',
                      year: 'numeric',
                    })}
                  </Badge>
                )}
                <Badge variant="success">
                  Свободно: {freeAudiences.freeAudiences.length}
                </Badge>
                <Badge variant="danger">
                  Занято: {freeAudiences.occupiedAudiences.length}
                </Badge>
                <span className="text-xs text-dark-textMuted">
                  Групп проверено: {freeAudiences.groupsChecked}
                  {freeAudiences.groupsFailed > 0
                    ? ` (ошибок: ${freeAudiences.groupsFailed})`
                    : ''}
                  {` • занятий: ${freeAudiences.lessonsCount}`}
                </span>
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card>
                  <CardContent className="p-4 sm:p-6">
                    <h2 className="text-lg font-semibold text-dark-text mb-3">
                      Свободные аудитории
                    </h2>
                    {freeAudiences.freeAudiences.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {freeAudiences.freeAudiences.map((audience) => (
                          <Badge key={audience} variant="success">{audience}</Badge>
                        ))}
                      </div>
                    ) : (
                      <p className="text-dark-textMuted text-sm">Свободных аудиторий нет</p>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardContent className="p-4 sm:p-6">
                    <h2 className="text-lg font-semibold text-dark-text mb-3">
                      Занятые аудитории
                    </h2>
                    {freeAudiences.occupiedAudiences.length > 0 ? (
                      <div className="flex flex-wrap gap-2">
                        {freeAudiences.occupiedAudiences.map((audience) => (
                          <Badge key={audience} variant="danger">{audience}</Badge>
                        ))}
                      </div>
                    ) : (
                      <p className="text-dark-textMuted text-sm">Занятых аудиторий нет</p>
                    )}
                  </CardContent>
                </Card>
              </div>

              {freeAudiences.updatedAt && (
                <p className="text-xs text-dark-textMuted">
                  Обновлено: {formatMoscowDateTime(freeAudiences.updatedAt)}
                </p>
              )}
            </>
          )}
        </>
      )}

      <Lightbox src={previewImage} alt="Фото преподавателя" onClose={() => setPreviewImage(null)} />
    </div>
  );
}
