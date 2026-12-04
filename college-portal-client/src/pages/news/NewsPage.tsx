import { useEffect, useState } from 'react';
import { Link, useNavigate, useLocation, useParams, useSearchParams } from 'react-router-dom';
import { newsApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { Card, CardHeader, CardContent } from '../../components/ui/Card';
import { Badge } from '../../components/ui/Badge';
import { Button } from '../../components/ui/Button';
import { Avatar } from '../../components/ui/Avatar';
import { Input, Textarea } from '../../components/ui/Input';
import { KebabMenu } from '../../components/ui/KebabMenu';
import { NewsViewerModal } from '../../components/news/NewsViewerModal';
import { NewsImageField } from '../../components/news/NewsImageField';
import { formatMoscowDate } from '../../utils/datetime';
import { notifyFailure, notifySuccess } from '../../utils/notify';
import { shortName } from '../../utils/names';
import { pageCache } from '../../utils/pageCache';
import { FunLoader } from '../../components/ambient/FunLoader';
import { NEWS } from '../../components/ambient/loadPhrases';
import type { AnnouncementListItem, Announcement } from '../../types';

export function NewsPage() {
  const params = useParams<{ id?: string }>();
  const isDetail = !!params.id;
  const { user, hasPermission } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const listCacheKey = `news:list:${user?.studentProfile?.studyGroupId ?? 'all'}`;
  const detailCacheKey = params.id ? `news:detail:${params.id}` : '';
  const cachedNews = isDetail ? undefined : pageCache.get<AnnouncementListItem[]>(listCacheKey);
  const cachedDetail = isDetail ? pageCache.get<Announcement>(detailCacheKey) : undefined;

  const [news, setNews] = useState<AnnouncementListItem[]>(cachedNews ?? []);
  const [detail, setDetail] = useState<Announcement | null>(cachedDetail ?? null);
  const [isLoading, setIsLoading] = useState(!cachedNews && !cachedDetail);
  const [error, setError] = useState('');
  const [paramsQuery, setParamsQuery] = useSearchParams();
  const selectedId = paramsQuery.get('item');
  const viewNews = news.find(item => item.id === selectedId) ?? null;
  const setViewNews = (item: AnnouncementListItem | null) => {
    if (item) setParamsQuery({ item: item.id }, { state: { openedFromFeed: true } });
    else if (location.state?.openedFromFeed) navigate(-1);
    else setParamsQuery({}, { replace: true });
  };
  const [editingNews, setEditingNews] = useState(false);
  const [editForm, setEditForm] = useState({ title: '', body: '', imageUrl: null as string | null });
  const [editError, setEditError] = useState('');
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [imageError, setImageError] = useState('');

  const _formatDate = (dateStr: string) =>
    formatMoscowDate(dateStr, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

  const loadNews = async () => {
    const cacheKey = isDetail && params.id ? `news:detail:${params.id}` : listCacheKey;
    const cachedValue = pageCache.get(cacheKey);
    setIsLoading(!cachedValue);
    // Switching between two cached pages must not keep showing the previous
    // one while the network request is in flight.
    if (cachedValue) {
      if (isDetail) setDetail(cachedValue as Announcement);
      else setNews(cachedValue as AnnouncementListItem[]);
    }
    setError('');
    try {
      if (isDetail && params.id) {
        const response = await newsApi.getById(params.id);
        pageCache.set(cacheKey, response.data);
        setDetail(response.data);
      } else {
        const response = await newsApi.getNews(user?.studentProfile?.studyGroupId);
        const items = response.data || [];
        pageCache.set(cacheKey, items);
        setNews(items);
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Не удалось загрузить новости');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadNews();
  }, [params.id]);

  if (isLoading && isDetail) {
    return <FunLoader pool={NEWS} label="Загрузка новостей" />;
  }

  if (error) {
    return (
      <Card variant="hover" className="text-center py-12">
        <div className="text-red-400 mb-4">{error}</div>
        <Button onClick={loadNews}>Попробовать снова</Button>
      </Card>
    );
  }

  const isAdmin = hasPermission('NewsManage');

  const saveNews = async () => {
    if (!detail) return;
    const title = editForm.title.trim();
    if (!title) {
      setEditError('Введите заголовок');
      return;
    }
    try {
      const res = await newsApi.update(detail.id, {
        title,
        body: editForm.body,
        publishedAt: detail.publishedAt,
        isPublished: detail.isPublished,
        imageUrl: editForm.imageUrl ?? null,
      });
      setDetail(res.data);
      if (detailCacheKey) pageCache.set(detailCacheKey, res.data);
      setEditingNews(false);
      setEditError('');
      notifySuccess('Новость сохранена');
    } catch (err: any) {
      setEditError(err.response?.data?.message || 'Не удалось сохранить');
      notifyFailure(err, 'Не удалось сохранить');
    }
  };

  const deleteNews = async () => {
    if (!detail) return;
    if (!confirm('Удалить новость?')) return;
    try {
      await newsApi.delete(detail.id);
      pageCache.delete(detailCacheKey);
      pageCache.delete(listCacheKey);
      navigate('/news');
      notifySuccess('Новость удалена');
    } catch (err: any) {
      setEditError(err.response?.data?.message || 'Не удалось удалить новость');
      notifyFailure(err, 'Не удалось удалить новость');
    }
  };

  if (isDetail) {
    if (!detail) {
      return (
        <Card variant="hover" className="text-center py-12">
          <p className="text-red-400">Новость не найдена</p>
          <Link to="/news"><Button variant="primary" className="mt-4">К списку новостей</Button></Link>
        </Card>
      );
    }

    return (
      <div className="space-y-6 max-w-3xl">
        <Link to="/news" className="inline-flex items-center gap-2 text-sm text-dark-textMuted hover:text-primary-400 transition-colors">
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
          Назад к новостям
        </Link>

        <Card variant="hover">
          <CardHeader>
            <div className="flex items-start justify-between gap-2">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-3 mb-3 flex-wrap">
                  <Badge variant={detail.isPublished ? 'success' : 'default'}>
                    {detail.isPublished ? 'Опубликовано' : 'Черновик'}
                  </Badge>
                  {detail.studyGroupName && (
                    <Badge variant="primary">{detail.studyGroupName}</Badge>
                  )}
                </div>
                <h1 className="text-2xl font-bold text-dark-text">{detail.title}</h1>
                <div className="flex items-center gap-3 text-sm text-dark-textMuted mt-2 flex-wrap">
                  <span>👤 {shortName(detail.authorName)}</span>
                  <span>📅 {_formatDate(detail.publishedAt)}</span>
                  {detail.updatedAt && <span>✏️ Обновлено {_formatDate(detail.updatedAt)}</span>}
                </div>
              </div>
              {isAdmin && (
                <KebabMenu
                  ariaLabel="Меню новости"
                  items={[
                    {
                      label: editingNews ? 'Скрыть редактирование' : 'Редактировать',
                      onClick: () => {
                        setEditForm({ title: detail.title, body: detail.body, imageUrl: detail.imageUrl ?? null });
                        setEditError('');
                        setImageError('');
                        setEditingNews((v) => !v);
                      },
                    },
                    { label: 'Удалить', danger: true, onClick: deleteNews },
                  ]}
                />
              )}
            </div>
          </CardHeader>
          {editingNews && (
            <CardContent className="border-t border-dark-border space-y-3">
              {editError && <p className="text-sm text-red-400">{editError}</p>}
              <Input
                label="Заголовок"
                value={editForm.title}
                onChange={(e) => setEditForm({ ...editForm, title: e.target.value })}
                maxLength={200}
              />
              <Textarea
                label="Текст"
                value={editForm.body}
                onChange={(e) => setEditForm({ ...editForm, body: e.target.value })}
                rows={6}
              />
              <NewsImageField
                imageUrl={editForm.imageUrl}
                uploading={isUploadingImage}
                error={imageError}
                onUploaded={(url) => {
                  setEditForm((f) => ({ ...f, imageUrl: url }));
                  setImageError('');
                }}
                onRemoved={() => setEditForm((f) => ({ ...f, imageUrl: null }))}
                onUploadingChanged={setIsUploadingImage}
                onError={setImageError}
              />
              <Button onClick={saveNews}>Сохранить</Button>
            </CardContent>
          )}
          {detail.imageUrl && !editingNews && (
            <CardContent className="pt-0">
              <img
                src={detail.imageUrl}
                alt="Картинка новости"
                className="w-full rounded-xl max-h-96 object-cover"
              />
            </CardContent>
          )}
          <CardContent>
            <div className="prose prose-dark max-w-none">
              <p className="whitespace-pre-wrap text-dark-text">{detail.body}</p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-dark-text">Новости и объявления</h1>
          <p className="text-dark-textMuted">Последние новости колледжа</p>
        </div>
      </div>

      {isLoading ? (
        <FunLoader compact pool={NEWS} label="Загрузка новостей" />
      ) : news.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {news.map((item) => (
            <Card key={item.id} variant="hover" className="group overflow-hidden">
              <button type="button" onClick={() => setViewNews(item)} className="block w-full text-left">
                {item.imageUrl && (
                  <div className="relative h-44 sm:h-48 overflow-hidden">
                    <img
                      src={item.imageUrl}
                      alt=""
                      loading="lazy"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/30 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                  </div>
                )}
                <CardContent className="p-4 pb-3 flex flex-col gap-2.5 h-full">
                  <div className="flex items-center gap-2 mb-1 flex-wrap">
                    <Badge variant={item.isPublished ? 'success' : 'default'}>
                      {item.isPublished ? 'Опубликовано' : 'Черновик'}
                    </Badge>
                    {item.studyGroupName && <Badge variant="primary">{item.studyGroupName}</Badge>}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="font-semibold text-base text-dark-text group-hover:text-primary-400 transition-colors line-clamp-2">{item.title}</h3>
                    <p className="text-sm text-dark-textMuted line-clamp-3 mt-1">{item.body}</p>
                  </div>
                  <div className="flex items-center gap-2 pt-2 border-t border-dark-border/60">
                    <Avatar src={item.authorAvatar || undefined} name={item.authorName} size="xs" />
                    <span className="text-xs text-dark-textMuted truncate">
                      {shortName(item.authorName)} · {_formatDate(item.publishedAt)}
                    </span>
                  </div>
                </CardContent>
              </button>
            </Card>
          ))}
        </div>
      ) : (
        <Card variant="hover" className="text-center py-12">
          <svg className="w-16 h-16 mx-auto text-dark-border mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 20H5a2 2 0 01-2-2V6a2 2 0 012-2h10a2 2 0 012 2v1m2 13a2 2 0 01-2-2V7m2 13a2 2 0 002-2V9a2 2 0 00-2-2h-2m-4-3H9M7 16h6M7 8h6v4H7V8z" />
          </svg>
          <p className="text-dark-textMuted mb-4">Новостей пока нет</p>
        </Card>
      )}

      <NewsViewerModal announcement={viewNews} onClose={() => setViewNews(null)} />
    </div>
  );
}