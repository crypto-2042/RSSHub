import { load } from 'cheerio';
import type { Context } from 'hono';

import type { Route } from '@/types';
import cache from '@/utils/cache';
import got from '@/utils/got';
import ofetch from '@/utils/ofetch';

export const route: Route = {
    path: '/:section?',
    categories: ['finance'],
    example: '/okx/new-listings',
    parameters: {
        section: {
            description: '公告版块',
            default: 'latest-announcements',
            options: [
                {
                    value: 'latest-announcements',
                    label: '最新公告',
                },
                {
                    value: 'new-listings',
                    label: '新币种上线',
                },
                {
                    value: 'delistings',
                    label: '币对下线',
                },
                {
                    value: 'trading-updates',
                    label: '交易规则更新',
                },
                {
                    value: 'deposit-withdrawal-suspension-resumption',
                    label: '充提暂停/恢复公告',
                },
                {
                    value: 'p2p-trading',
                    label: 'C2C 公告',
                },
                {
                    value: 'web3',
                    label: 'Web3',
                },
                {
                    value: 'earn-and-loan',
                    label: '赚币与借币',
                },
                {
                    value: 'jumpstart',
                    label: 'Jumpstart',
                },
                {
                    value: 'api',
                    label: 'API公告',
                },
                {
                    value: 'okb-buy-back-burn',
                    label: 'OKB销毁',
                },
                {
                    value: 'others',
                    label: '其他',
                },
            ],
        },
    },
    features: {
        requireConfig: false,
        requirePuppeteer: false,
        antiCrawler: false,
        supportBT: false,
        supportPodcast: false,
        supportScihub: false,
    },
    radar: [
        {
            source: ['www.okx.com/zh-hans/help/section/:section'],
            target: '/:section',
        },
    ],
    name: '公告',
    maintainers: ['lxl66566'],
    handler,
};

async function handler(ctx: Context) {
    const baseUrl = 'https://www.okx.com';
    let { section = 'latest-announcements' } = ctx.req.param();
    section = section.replace(/^announcements-/, '');

    const data = await ofetch(`${baseUrl}/zh-hans/help/section/announcements-${section}`);
    const $ = load(data);

    const legacyState = $('script[data-id="__app_data_for_ssr__"]').text();
    const hydrationState = $('script[data-okfe-hydration-state]')
        .toArray()
        .map((script) =>
            $(script)
                .text()
                .match(/window\.__INIT_STATE__\.appContext\s*=\s*parseData\(("(?:[^"\\]|\\.)*")/)
        )
        .find(Boolean);
    if (!hydrationState && !legacyState) {
        throw new Error('OKX announcement page is missing its hydration state');
    }
    // OKX embeds the JSON as a string literal. Decode it without executing page scripts.
    const ssrData = hydrationState ? JSON.parse(JSON.parse(hydrationState[1])) : JSON.parse(legacyState);
    const itemsTemp: Array<{ title: string; link: string; pubDate: Date }> =
        ssrData?.appContext?.initialProps?.sectionData?.articleList?.list?.map((item: { title: string; slug: string; publishTime: number | string }) => ({
            title: item.title,
            link: `${baseUrl}/zh-hans/help/${item.slug}`,
            pubDate: new Date(item.publishTime),
        })) || [];

    const items = await Promise.all(
        itemsTemp.map((item) =>
            cache.tryGet(item.link, async () => {
                const response = await got(item.link);
                const $ = load(response.data);
                const content = $('div[class^="richTextContent-"], div[class^="index_richTextContent"]').html();

                return {
                    ...item,
                    description: content || '内容获取失败',
                };
            })
        )
    );

    return {
        title: ssrData?.appContext?.serverSideProps?.sectionOutline?.title || 'Unknown',
        link: `${baseUrl}/zh-hans/help/section/announcements-${section}`,
        item: items,
        allowEmpty: true,
    };
}
