// ==========================================================================
// AetherPMO G2B (나라장터) 공고 응답 공통 정규화 모듈
// 본공고(BID)와 사전규격(PRE_SPEC) 응답 구조를 공통 필드명으로 통일하고
// 기존 필드(id, title, organization, registeredAt, deadline 등)와의 하위 호환성 유지
// ==========================================================================

function pickText(candidates, fallback = '-') {
    if (!Array.isArray(candidates)) return fallback;
    for (const val of candidates) {
        if (val === undefined || val === null) continue;
        const str = String(val).trim();
        if (str && str.toLowerCase() !== 'undefined' && str.toLowerCase() !== 'null') {
            return str;
        }
    }
    return fallback;
}

function pickNumber(...candidates) {
    for (const val of candidates) {
        if (val === undefined || val === null || val === '') continue;
        const cleaned = typeof val === 'string' ? val.replace(/,/g, '').trim() : val;
        if (cleaned === '') continue;
        const num = Number(cleaned);
        if (Number.isFinite(num) && num > 0) {
            return num;
        }
    }
    return 0;
}

function normalizeDateStr(value) {
    if (value === undefined || value === null) return '-';
    const str = String(value).trim();
    if (!str || str === '-' || str.toLowerCase() === 'undefined' || str.toLowerCase() === 'null') {
        return '-';
    }

    // YYYY-MM-DD 또는 YYYY-MM-DD HH:mm:ss
    const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (isoMatch) {
        return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
    }

    // YYYY/MM/DD 또는 YYYY.MM.DD
    const sepMatch = str.match(/^(\d{4})[/.](\d{2})[/.](\d{2})/);
    if (sepMatch) {
        return `${sepMatch[1]}-${sepMatch[2]}-${sepMatch[3]}`;
    }

    // YYYYMMDD 또는 YYYYMMDDHHmmss
    const digitsMatch = str.match(/^(\d{4})(\d{2})(\d{2})/);
    if (digitsMatch) {
        return `${digitsMatch[1]}-${digitsMatch[2]}-${digitsMatch[3]}`;
    }

    return '-';
}

function buildPreSpecFallbackUrl(announcementNo) {
    if (!announcementNo || announcementNo === '-') return '#';
    return `https://www.g2b.go.kr:8081/ep/preparation/prestd/preStdDtl.do?preStdRegNo=${encodeURIComponent(announcementNo)}`;
}

function buildBidFallbackUrl(announcementNo, announcementOrd = '000') {
    if (!announcementNo || announcementNo === '-') return '#';
    return `https://www.g2b.go.kr/link/PNPE027_01/single/?bidPbancNo=${encodeURIComponent(announcementNo)}&bidPbancOrd=${encodeURIComponent(announcementOrd || '000')}`;
}

function formatPreSpecItem(item, idx = 0, category = '용역') {
    if (!item || typeof item !== 'object') return null;

    const announcementNo = pickText([
        item.bfSpecRgstNo,
        item.priorSpecRgstNo,
        item.ssstndrdRgstNo,
        item.publicPrcureThngNo,
        item.rgstNo
    ], '-');

    const name = pickText([
        item.prdctClsfcNoNm,
        item.prdctNm,
        item.bizNm,
        item.ssstndrdNm,
        item.prcurRqstPrdnm,
        item.prcurRqstNm,
        item.publicPrcureThngNm,
        item.ntceNm,
        item.bidNtceNm
    ], '-');

    const customer = pickText([
        item.rlDminsttNm,
        item.dminsttNm,
        item.orderInsttNm,
        item.ntceInsttNm,
        item.rcvInsttNm
    ], '-');

    const ntceInsttNm = pickText([
        item.orderInsttNm,
        item.ntceInsttNm,
        customer
    ], '-');

    const publishDate = normalizeDateStr(
        item.rgstDt ||
        item.rlseDt ||
        item.publicDt ||
        item.rcptDt ||
        item.prcureReqDt
    );

    const endDate = normalizeDateStr(
        item.opninRgstClseDt ||
        item.opninRcptClseDt ||
        item.opninRcptClseDate ||
        item.opnyRcvClseDt ||
        item.opninRcptDeadlineDt ||
        item.opninRcptEndDt
    );

    const asignBdgtAmt = pickNumber(item.asignBdgtAmt);
    const presmptPrce = pickNumber(item.presmptPrce);
    const budget = pickNumber(item.asignBdgtAmt, item.presmptPrce, item.budgetAmt, item.budget);

    const businessType = pickText([
        category,
        item.businessType,
        item.bsnsDivNm
    ], '용역');

    const url = pickText([
        item.bfSpecRgstUrl,
        item.detailUrl,
        item.g2bUrl
    ], '') || buildPreSpecFallbackUrl(announcementNo);

    const attachmentUrl = pickText([
        item.specDocFileUrl1,
        item.specDocFileUrl2,
        item.specDocFileUrl3,
        item.specDocFileUrl4,
        item.specDocFileUrl5
    ], '');

    const id = announcementNo !== '-'
        ? `PRE_SPEC-${announcementNo}`
        : `PRE_SPEC-${idx}`;

    return {
        // 공통 정규화 필드 (본공고/사전규격 통일)
        id,
        sourceType: 'PRE_SPEC',
        sourceLabel: '사전규격',
        announcementType: 'pre',
        announcementNo,
        announcementOrd: '',
        name,
        customer,
        ntceInsttNm,
        publishDate,
        endDate,
        budget,
        presmptPrce,
        asignBdgtAmt,
        businessType,
        url,
        attachmentUrl,
        // 기존 사전규격 API 호환 별칭 필드
        title: name,
        organization: customer,
        registeredAt: publishDate,
        deadline: endDate,
        raw: item
    };
}

function formatBidItem(item, idx = 0) {
    if (!item || typeof item !== 'object') return null;

    const announcementNo = pickText([
        item.bidNtceNo,
        item.untyNtceNo
    ], '-');

    const announcementOrd = pickText([item.bidNtceOrd], '000');

    const name = pickText([
        item.bidNtceNm,
        item.ntceNm
    ], '-');

    const customer = pickText([
        item.dminsttNm,
        item.ntceInsttNm
    ], '-');

    const ntceInsttNm = pickText([
        item.ntceInsttNm,
        item.dminsttNm
    ], '-');

    const publishDate = normalizeDateStr(item.bidNtceDt || item.rgstDt);
    const endDate = normalizeDateStr(item.bidClseDt);

    const asignBdgtAmt = pickNumber(item.asignBdgtAmt);
    const presmptPrce = pickNumber(item.presmptPrce);
    const budget = pickNumber(item.asignBdgtAmt, item.presmptPrce, item.budget);

    const businessType = pickText([
        item.srvceDivNm,
        item.bsnsDivNm
    ], '용역');

    const url = pickText([
        item.bidNtceDtlUrl,
        item.bidNtceUrl,
        item.detailUrl
    ], '') || buildBidFallbackUrl(announcementNo, announcementOrd);

    const attachmentUrl = pickText([
        item.ntceSpecDocUrl1,
        item.stdNtceDocUrl
    ], '');

    const id = announcementNo !== '-'
        ? `BID-${announcementNo}-${announcementOrd}`
        : `BID-${idx}`;

    return {
        // 공통 정규화 필드 (본공고/사전규격 통일)
        id,
        sourceType: 'BID',
        sourceLabel: '본공고',
        announcementType: 'bid',
        announcementNo,
        announcementOrd,
        name,
        customer,
        ntceInsttNm,
        publishDate,
        endDate,
        budget,
        presmptPrce,
        asignBdgtAmt,
        businessType,
        url,
        attachmentUrl,
        cntrctCnclsMthdNm: pickText([item.cntrctCnclsMthdNm], ''),
        bidBeginDt: pickText([item.bidBeginDt], ''),
        bidClseDt: pickText([item.bidClseDt], ''),
        opengDt: pickText([item.opengDt], ''),
        // 기존 호환 별칭 필드
        title: name,
        organization: customer,
        registeredAt: publishDate,
        deadline: endDate,
        raw: item
    };
}

function normalizeMatchText(str) {
    if (!str) return '';
    return String(str).toLowerCase().replace(/\s+/g, '').normalize('NFC');
}

function filterAnnouncementsByQuery(announcements, { bidNtceNm = '', dminsttNm = '' } = {}) {
    let list = Array.isArray(announcements) ? announcements : [];

    const normTitle = normalizeMatchText(bidNtceNm);
    if (normTitle) {
        list = list.filter((ann) => {
            const raw = ann.raw || {};
            const fields = [
                ann.name,
                ann.title,
                ann.announcementNo,
                raw.prdctClsfcNoNm,
                raw.bfSpecRgstNo,
                raw.bidNtceNm,
                raw.bidNtceNo
            ];
            return fields.some((f) => normalizeMatchText(f).includes(normTitle));
        });
    }

    const normOrg = normalizeMatchText(dminsttNm);
    if (normOrg && normOrg !== 'all' && normOrg !== '전체' && normOrg !== '전체수요기관') {
        list = list.filter((ann) => {
            const raw = ann.raw || {};
            const fields = [
                ann.customer,
                ann.organization,
                ann.ntceInsttNm,
                raw.rlDminsttNm,
                raw.dminsttNm,
                raw.orderInsttNm,
                raw.ntceInsttNm
            ];
            return fields.some((f) => normalizeMatchText(f).includes(normOrg));
        });
    }

    return list;
}

module.exports = {
    pickText,
    pickNumber,
    normalizeDateStr,
    buildPreSpecFallbackUrl,
    buildBidFallbackUrl,
    formatPreSpecItem,
    formatBidItem,
    filterAnnouncementsByQuery
};
