import { extraTopicsA, extraQuestionsA } from './extra-a.js'
import { extraTopicsB, extraQuestionsB } from './extra-b.js'

const scope = 'https://www.itsec.gov.cn/ryzc/rsqsxz/ccc/201707/P020261010531710421282.pdf#page=7'

export const domains = [
  ['foundations', '网络空间安全基础', '目标与责任'],
  ['regulation', '网络空间安全监管', '目标与责任'],
  ['management', '信息安全管理', '目标与责任'],
  ['support', '网络空间安全支撑技术', '控制与适用条件'],
  ['environment', '物理与计算环境安全', '控制与适用条件'],
  ['software', '软件安全', '控制与适用条件'],
  ['networks', '网络安全技术基础', '控制与适用条件'],
  ['operations', '安全工程与运营', '运营与恢复'],
  ['continuity', '业务连续性', '运营与恢复'],
  ['information', '信息内容安全', '运营与恢复'],
  ['cloud', '云计算安全', '特定环境'],
  ['data', '数据安全', '特定环境'],
  ['ai', '人工智能安全', '特定环境'],
  ['ics', '工控安全', '特定环境'],
].map(([id, name, group]) => ({ id, name, group, sourceUrl: scope }))

const rpo = 'https://csrc.nist.gov/glossary/term/recovery_point_objective'
const rto = 'https://csrc.nist.gov/glossary/term/recovery_time_objective'
const bia = 'https://csrc.nist.gov/pubs/sp/800/34/r1/upd1/final'

export const topics = [
  {
    id: 'recovery-objectives', domainId: 'continuity', name: '区分恢复点与恢复时间目标',
    summary: 'RPO 界定数据必须回到的时间点。RTO 界定系统中断后需要在多长时间内恢复。先圈出题干约束的是数据记录，还是服务恢复。',
    sourceUrl: rpo, sourceLabel: 'NIST 术语表 · RPO', sources: [{ url: rpo, label: '恢复点目标 RPO' }, { url: rto, label: '恢复时间目标 RTO' }],
  },
  {
    id: 'impact-analysis', domainId: 'continuity', name: '用业务影响分析确定恢复优先级',
    summary: '业务影响分析（BIA）检查业务中断的后果、关键资源和相互依赖。比较不同中断时长的影响，再安排恢复顺序。',
    sourceUrl: bia, sourceLabel: 'NIST SP 800-34 Rev. 1 · §3.2', sources: [{ url: bia, label: '应急规划指南 §3.2' }],
  },
  ...extraTopicsA, ...extraTopicsB,
]

function exercise(id, topicId, usage, prompt, options, answer, explanation, sourceUrl) {
  return {
    id, groupId: id, topicId, domainId: 'continuity', usage, prompt, options, answer,
    explanation, sourceUrl,
    sourceLabel: sourceUrl === rpo ? 'NIST 术语表 · RPO' : sourceUrl === rto ? 'NIST 术语表 · RTO' : 'NIST SP 800-34 Rev. 1 · §3.2',
    version: '2026-12-v1', origin: '原创模拟', verified: true,
  }
}

const recovery = 'recovery-objectives'
const impact = 'impact-analysis'
export const questions = [
  exercise('order-window', recovery, 'practice',
    '订单系统恢复时，业务方最多能接受最近 15 分钟的交易需要人工补录。这条约束应记录在哪项指标中？',
    ['恢复时间目标 RTO', '恢复点目标 RPO', '业务高峰期长度', '设备平均修复时间'], 1,
    '被约束的是可能缺失的交易。RPO 将可接受的数据回退量表示为时间窗口。', rpo),
  exercise('dispatch-restart', recovery, 'practice',
    '调度台要求系统停机后 40 分钟内恢复派车。为了验收这项要求，应测量哪段时间？',
    ['相邻两次备份的间隔', '最后一条可恢复记录距故障发生的时长', '从服务中断到恢复派车的时长', '两次独立故障之间的间隔'], 2,
    '这里限定恢复派车所用的时间，应将实测恢复时长与 RTO 比较。', rto),
  exercise('snapshot-choice', recovery, 'practice',
    '仓库在 14:00 中断服务，要求 RPO 不超过 15 分钟。下列时间点的数据都可完整恢复，哪个是最早仍满足要求的时间点？',
    ['13:40', '13:45', '13:50', '13:55'], 1,
    '14:00 往前 15 分钟是 13:45。更晚的恢复点同样合格，但题目要求找最早边界。', rpo),
  exercise('two-requirements', recovery, 'practice',
    '合同分别约定“失去的变更最多 5 分钟”和“服务最多用 2 小时恢复”。应怎样填写目标？',
    ['RPO 2 小时，RTO 5 分钟', 'RPO 和 RTO 都是 2 小时', '只有 RPO 可以从合同中确定', 'RPO 5 分钟，RTO 2 小时'], 3,
    '可丢失的变更对应恢复点。恢复服务所需的时长对应恢复时间目标。', rpo),
  exercise('backup-frequency', recovery, 'practice',
    '团队将备份间隔从 60 分钟缩短到 10 分钟。要判断 RTO 是否已经达标，最需要补充哪项证据？',
    ['实测从中断到可用的服务恢复时长', '备份文件总数', '最后一次成功备份的时间戳', '数据归档的保留期限'], 0,
    '备份变密有助于缩小数据丢失窗口，恢复服务需要多久仍须单独测量。', rto),
  exercise('clinic-exercise', recovery, 'retest',
    '门诊挂号在 09:00 停止，09:28 恢复可用，恢复后的最新一笔记录是 08:42。目标为 RTO 30 分钟、RPO 10 分钟。如何判读？',
    ['两项均满足', '仅 RPO 满足', '仅 RTO 满足', '两项均超限'], 2,
    '服务恢复用了 28 分钟，满足 30 分钟目标。数据回退了 18 分钟，超过 10 分钟。', rpo),
  exercise('funding-choice', recovery, 'retest',
    '票务组已能完整恢复中断前的所有订单，但恢复服务用了 3 小时。业务要求 1 小时内重新售票。最应优先改进什么？',
    ['延长归档保留期限', '缩短从中断到重新售票的流程', '缩短数据备份间隔', '增大报表导出批次'], 1,
    '订单已完整恢复，此次超限的是服务恢复时长。需要优先缩短恢复流程以满足 RTO。', rto),
  exercise('coldstore-timestamp', recovery, 'retest',
    '冷链平台的负责人要确认本次恢复达到了数据回退窗口目标。仅需比较哪两个时间点？',
    ['业务中断与月报签发', '恢复服务与故障通报', '事件发现与工单关闭', '业务中断与恢复数据中的最新有效记录'], 3,
    '中断时点到恢复数据的最新有效时点之间的差值反映此次回退窗口，可以与 RPO 对照。', rpo),
  exercise('restore-signoff', recovery, 'retest',
    '演练中备份恢复在 10:12 完成，但到 10:32 用户才能下单。系统 10:00 中断，约定 25 分钟内可下单。验收应怎样记录？',
    ['恢复用时 32 分钟，超出目标', '恢复用时 12 分钟，符合目标', '数据回退 20 分钟，符合目标', '备份间隔 32 分钟，超出目标'], 0,
    '服务可用的判据是用户能够下单。10:00 到 10:32 经历 32 分钟，超过业务约定的 RTO。', rto),
  exercise('bia-interview', impact, 'practice',
    '做业务影响分析时，访谈财务结算负责人。哪个问题最直接支持恢复优先级的判断？',
    ['现有服务器的采购单价是多少？', '替换单台磁盘通常需要多久？', '结算中断半天与两天分别会造成什么后果？', '过去一年设备报修多少次？'], 2,
    '不同时长的中断后果可以帮助识别业务对恢复时间的要求，并支持恢复顺序决策。', bia),
  exercise('dependency-chain', impact, 'practice',
    '结算列为第一优先，但恢复演练中结算服务必须依赖身份目录才能启动。BIA 清单应怎样补充？',
    ['将身份目录排在所有业务之后', '只记录结算系统的采购价格', '仅增加结算的维护联系人', '记录该依赖，并在恢复顺序中安排目录先行或同步就绪'], 3,
    '关键业务要实际恢复，需要识别支撑资源及相互依赖，按业务可用的条件安排顺序。', bia),
  exercise('bia-vs-likelihood', impact, 'practice',
    '负责人已有设备故障概率表，仍无法判断哪些业务承受不起长时间中断。下一步最合适的工作是什么？',
    ['分别分析各业务中断后的影响随时间怎样变化', '按故障概率给所有客户排序', '仅凭硬件维保等级排出恢复顺序', '用设备数量代替业务损失'], 0,
    '故障发生概率无法直接说明业务中断后的损失与时限。BIA 要把影响关联到具体业务。', bia),
  exercise('minimum-resource', impact, 'practice',
    '供应商交付中断时，采购团队需要维持核心订单流转。为了制定恢复计划，BIA 最需要确定什么？',
    ['最近一次采购的最高价格', '哪些人员、记录和服务是核心订单流转的必要资源', '将业务系统的全部历史采购单汇总', '统计公司每月采购合同总额'], 1,
    '识别完成关键流程需要的资源，有助于确定连续性要求和资源恢复的优先级。', bia),
  exercise('season-peak', impact, 'practice',
    '工资核算系统在发薪日前与平时停用一天的后果差别很大。应如何改进 BIA？',
    ['只采用全年平均值', '只按磁盘容量排序', '记录关键时点及该时点停用产生的影响', '仅引用最近一次演练的恢复时长'], 2,
    '恢复要求来自实际业务中断的后果。业务日历会改变中断影响，应在分析中保留。', bia),
  exercise('shipping-cutoff', impact, 'retest',
    '装运系统下午停用会错过港口截单。另一套报表能人工维持三天。资源只够先恢复一项，哪项依据最充分？',
    ['结合截单损失和代替流程可维持的时长安排装运优先', '优先恢复页数最多的报表', '优先恢复采购最贵的机器', '优先恢复开启时间最长的服务器'], 0,
    '截单后果和人工替代流程界定了业务对中断的容忍程度，应基于这些影响排序。', bia),
  exercise('outsourced-link', impact, 'retest',
    '院内预约系统已恢复，预约仍因外部短信网关不可用而无法确认。BIA 复核应补哪条记录？',
    ['最近一次全员演练的参加人数', '内网数据库的总磁盘容量', '过去一年的工单关闭速度', '预约确认对网关的依赖及网关中断对业务的影响'], 3,
    '实际服务可用性还依赖外部支撑资源。BIA 应覆盖关键依赖及其失效对业务的后果。', bia),
  exercise('priority-refresh', impact, 'retest',
    '原本可以暂停两天的服务新增当日履约义务。项目组如何决定是否提高恢复优先级？',
    ['沿用去年排序直到设备更换', '重新与业务方评估中断对履约的影响和必要恢复时限', '只比较后台进程数量', '只比较两套系统去年实际中断了多久'], 1,
    '业务义务变更会改变中断的实际影响。重新核对后果与容忍时限才能更新优先级。', bia),
  ...extraQuestionsA, ...extraQuestionsB,
]
