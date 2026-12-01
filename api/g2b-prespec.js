const {
    formatPreSpecItem,
    filterAnnouncementsByQuery
} = require('./lib/g2b-normalizer');

const PRE_SPEC_BASE_URL =
    'https://apis.data.go.kr/1230000/ao/HrcspSsstndrdInfoService';

const OPERATIONS_GENERAL = {
    '용역': 'getPublicPrcureThngInfoServc',
    '공사': 'getPublicPrcureThngInfoCnstwk',
    '물품': 'getPublicPrcureThngInfoThng',
    '외자': 'getPublicPrcureThngInfoFrgcpt'
};

function getDefaultDateRange() {
    const today = new Date();
    const past = new Date(today.getTime() - 30 * 24 * 60 * 60 * 1000);
    const fmt = (d) =>
        `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
    return {
        beginDate: `${fmt(past)}0000`,
        endDate: `${fmt(today)}2359`
    };
}

function cleanKey(value = '') {
    if (!value) return '';

    let cleaned = String(value)
        .trim()
        .replace(/^['"]|['"]$/g, '');

    if (cleaned.includes('%')) {
        try {
            cleaned = decodeURIComponent(cleaned);
        } catch (error) {
            console.warn('[G2B PreSpec Key Decode Warning]', error.message);
        }
    }

    return cleaned;
}

function toApiDate(value, fallbackTime) {
    if (!value) return '';

    const digits = String(value).replace(/\D/g, '');

    if (digits.length >= 12) {
        return digits.slice(0, 12);
    }

    if (digits.length === 8) {
        return `${digits}${fallbackTime}`;
    }

    return '';
}

function normalizeItems(items) {
    if (!items) return [];
    return Array.isArray(items) ? items : [items];
}

async function fetchCategory({
    category,
    serviceKey,
    pageNo,
    numOfRows,
    beginDate,
    endDate
}) {
    const operation = OPERATIONS_GENERAL[category];
    const url = new URL(`${PRE_SPEC_BASE_URL}/${operation}`);

    url.searchParams.set('serviceKey', serviceKey);
    url.searchParams.set('inqryDiv', '1');
    url.searchParams.set('pageNo', String(pageNo));
    url.searchParams.set('numOfRows', String(numOfRows));
    url.searchParams.set('type', 'json');

    if (beginDate) {
        url.searchParams.set('inqryBgnDt', beginDate);
    }

    if (endDate) {
        url.searchParams.set('inqryEndDt', endDate);
    }

    const safeUrl = url
        .toString()
        .replace(/serviceKey=[^&]+/, 'serviceKey=[REDACTED]');

    console.log('[G2B PreSpec Request]', {
        category,
        url: safeUrl
    });

    const response = await fetch(url);
    const rawText = await response.text();

    let data;

    try {
        data = JSON.parse(rawText);
    } catch (error) {
        throw new Error(
            `${category} 응답 JSON 파싱 실패: ${rawText.slice(0, 200)}`
        );
    }

    const header =
        data?.response?.header ||
        data?.OpenAPI_ServiceResponse?.cmmMsgHeader ||
        {};

    const resultCode =
        header.resultCode ||
        header.returnReasonCode ||
        '';

    const resultMsg =
        header.resultMsg ||
        header.errMsg ||
        header.returnAuthMsg ||
        '';

    if (!response.ok || (resultCode && resultCode !== '00' && resultCode !== '0')) {
        throw new Error(
            `${category} API 오류: HTTP ${response.status}, ` +
            `${resultCode || 'UNKNOWN'} ${resultMsg || ''}`.trim()
        );
    }

    const body = data?.response?.body || {};
    const rawItems =
        body?.items?.item ??
        body?.items ??
        [];

    const items = normalizeItems(rawItems);

    console.log('[G2B PreSpec Response]', {
        category,
        httpStatus: response.status,
        resultCode,
        resultMsg,
        totalCount: Number(body.totalCount || items.length),
        parsedItems: items.length
    });

    return {
        category,
        totalCount: Number(body.totalCount || items.length),
        items: items
            .map((item, idx) => formatPreSpecItem(item, idx, category))
            .filter(Boolean)
    };
}

module.exports = async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Cache-Control, Pragma');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    const serviceKey = cleanKey(
        process.env.G2B_PRE_SERVICE_KEY ||
        process.env.G2B_API_KEY ||
        ''
    );

    if (!serviceKey) {
        return res.status(500).json({
            error: true,
            message:
                'Vercel 환경변수 G2B_API_KEY 또는 ' +
                'G2B_PRE_SERVICE_KEY가 설정되지 않았습니다.'
        });
    }

    const query = {};
    if (req.query && typeof req.query === 'object') {
        Object.assign(query, req.query);
    }
    if (req.url) {
        try {
            const reqUrl = req.url.startsWith('http') ? req.url : `http://localhost${req.url}`;
            const parsedUrl = new URL(reqUrl);
            parsedUrl.searchParams.forEach((val, key) => {
                if (query[key] === undefined) query[key] = val;
            });
        } catch (e) {}
    }

    const pageNo = Number(query.pageNo || 1);
    const numOfRows = Number(query.numOfRows || 100);
    const bidNtceNm = String(query.bidNtceNm || query.bfSpecRgstNo || '').trim();
    const dminsttNm = String(query.dminsttNm || '').trim();

    const defaultRange = getDefaultDateRange();
    const beginDate =
        toApiDate(query.bgngDt || query.inqryBgnDt, '0000') ||
        defaultRange.beginDate;

    const endDate =
        toApiDate(query.endDt || query.inqryEndDt, '2359') ||
        defaultRange.endDate;

    const categories = [
        {
            category: '용역',
            operation: 'getPublicPrcureThngInfoServc'
        },
        {
            category: '공사',
            operation: 'getPublicPrcureThngInfoCnstwk'
        },
        {
            category: '물품',
            operation: 'getPublicPrcureThngInfoThng'
        },
        {
            category: '외자',
            operation: 'getPublicPrcureThngInfoFrgcpt'
        }
    ];

    const results = await Promise.allSettled(
        categories.map(item =>
            fetchCategory({
                ...item,
                serviceKey,
                pageNo,
                numOfRows,
                beginDate,
                endDate
            })
        )
    );

    let announcements = [];
    const warnings = [];
    let totalCount = 0;

    results.forEach((result, index) => {
        const category = categories[index].category;

        if (result.status === 'fulfilled') {
            totalCount += result.value.totalCount;
            announcements.push(...result.value.items);
            return;
        }

        warnings.push({
            category,
            message: result.reason?.message || '알 수 없는 오류'
        });
    });

    if (announcements.length === 0 && warnings.length === categories.length) {
        return res.status(502).json({
            error: true,
            serviceType: 'prespec',
            totalCount: 0,
            announcements: [],
            warnings
        });
    }

    const hasFilter = Boolean(bidNtceNm || (dminsttNm && dminsttNm !== 'all' && dminsttNm !== '전체'));
    if (hasFilter) {
        announcements = filterAnnouncementsByQuery(announcements, { bidNtceNm, dminsttNm });
        totalCount = announcements.length;
    }

    return res.status(200).json({
        error: false,
        serviceType: 'prespec',
        totalCount,
        announcements,
        warnings,
        path: '/api/g2b/prespec'
    });
};
