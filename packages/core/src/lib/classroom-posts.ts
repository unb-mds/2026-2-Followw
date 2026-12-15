import type { ClassroomPost, PostType } from '../queries/classrooms.ts';

import { formatClassroomDate, formatClassroomDateTime } from './classroom-details.ts';

export const postTypeLabels: Record<PostType, string> = {
    news: 'Notícia',
    topic: 'Tópico de aula',
    material: 'Material',
    assessment: 'Avaliação'
};

export const POST_FILTERS = ['all', 'news', 'topic', 'material', 'assessment'] as const;
export type PostFilter = (typeof POST_FILTERS)[number];

export const postFilterLabels: Record<PostFilter, string> = {
    all: 'Todas',
    news: 'Notícias',
    topic: 'Tópicos de aula',
    material: 'Materiais',
    assessment: 'Avaliações'
};

export const filterPosts = (posts: ClassroomPost[], filter: PostFilter) =>
    filter === 'all' ? posts : posts.filter((post) => post.type === filter);

export function postDateLabel(post: ClassroomPost) {
    if (post.starts_at) return formatClassroomDateTime(post.starts_at);
    if (post.starts_on) {
        const start = formatClassroomDate(post.starts_on);
        if (post.ends_on && post.ends_on !== post.starts_on) {
            return `${start} a ${formatClassroomDate(post.ends_on)}`;
        }
        return post.time_label ? `${start} · ${post.time_label}` : start;
    }
    if (post.ends_on) return formatClassroomDate(post.ends_on);
    if (post.published_at) return formatClassroomDateTime(post.published_at);
    return post.published_on ? formatClassroomDate(post.published_on) : null;
}

export function postLink(url: string | null | undefined) {
    if (!url) return null;
    try {
        const parsed = new URL(url);
        return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? url : null;
    } catch {
        return null;
    }
}

/** Tópicos por ID e os materiais de cada um, na ordem da lista. */
export function groupTopics(posts: ClassroomPost[]) {
    const topics = new Map<string, ClassroomPost>();
    const materials = new Map<string, ClassroomPost[]>();
    for (const post of posts) {
        if (post.type === 'topic') topics.set(post.id, post);
        else if (post.type === 'material' && post.topic_id) {
            const list = materials.get(post.topic_id);
            if (list) list.push(post);
            else materials.set(post.topic_id, [post]);
        }
    }
    return { topics, materials };
}

/** Prévia em texto simples: tira a marcação e as quebras do markdown. */
export function postPreview(content: string | null | undefined) {
    const text = content
        ?.replaceAll(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replaceAll(/[*_`>#~]+/g, '')
        .replaceAll(/\s+/g, ' ')
        .trim();
    return text || 'Clique para ler mais.';
}
