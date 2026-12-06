// The eight translated/adapted questions below are distributed under CC BY-SA 4.0.
// OWASP Top 10:2025 Question Bank by Krishna Vedala (kvedala), derived from the
// OWASP Top 10 and OWASP Cheat Sheet Series. Source line links identify each original.
const revision = 'c952b9b220be7284bcf2a69663c55e177fcd3f1e'
const bankUrl = 'https://github.com/kvedala/owasp-quiz/blob/' + revision + '/frontend/public/owasp_top10_2025_questions_final.json'
const attribution = {
  origin: 'OWASP 2025 公开练习', publisher: 'Krishna Vedala（kvedala），依据 OWASP 项目资料',
  license: 'CC BY-SA 4.0', licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0/',
  licenseStatementUrl: 'https://github.com/kvedala/owasp-quiz#license',
  publishedAt: '2026-01-29', version: '2026-01-29.c952b9b.zh1',
  translationNote: '社区题库中文译改，调整了选项顺序并补充解析。译改题沿用 CC BY-SA 4.0。',
}

const access = { topicId: 'least-privilege', domainId: 'support', referenceUrl: 'https://owasp.org/Top10/2025/A01_2025-Broken_Access_Control/' }
const config = { topicId: 'configuration-change', domainId: 'operations', referenceUrl: 'https://owasp.org/Top10/2025/A02_2025-Security_Misconfiguration/' }

function translated(topic, number, line, prompt, options, answer, explanation) {
  const id = 'external-owasp2025-' + number
  return { ...attribution, ...topic, id, groupId: id, usage: 'practice', prompt, options, answer,
    explanation, verified: true, originalRef: '第 ' + number + ' 题',
    sourceUrl: bankUrl + '#L' + line, sourceLabel: 'kvedala/owasp-quiz · 原题 ' + number,
  }
}

export const externalQuestions = [
  translated(access, 1, 25, '为 REST 接口落实访问控制时，哪项措施最直接？',
    ['只增加日志输出量', '在服务端按最小权限授权，默认拒绝未经明确允许的访问', '在所有接口加验证码', '把授权检查放在经过混淆的前端脚本中'], 1,
    '服务端是能对资源访问作出约束的受信任一方。增加日志有助于调查，但不能执行权限边界。'),
  translated(access, 2, 51, '多个服务的 GraphQL 解析器反复出现同类授权问题。哪项改进最能处理共同原因？',
    ['每次只修复被报告的单个问题', '只在负载均衡层限制流量', '关闭频繁出现的告警', '把一致的授权控制做成可重复使用的机制，推广到相关服务'], 3,
    '共用可复核的授权机制有助于消除不同服务重复实现导致的不一致，仍需检查各业务操作应有的权限。'),
  translated(access, 6, 155, '一个公开提供文件下载的服务还包含需要授权的内容。应怎样验证其访问控制？',
    ['结合代码审查、针对权限要求的测试和运行监测', '只依赖单元测试', '等待外部人员报告问题', '停用生产监测后再观察工单'], 0,
    '三类证据分别覆盖实现、预期行为和运行状态，能发现仅凭单一测试难以判断的缺口。'),
  translated(access, 7, 181, '多个批处理任务都需按相同策略判断能访问哪些记录。哪项设计更易维持一致授权？',
    ['依赖前端的功能开关决定权限', '将检查分别散放在各个控制器中', '集中维护策略并复用授权组件', '只把已知例外记入文档'], 2,
    '统一策略及复用组件有利于各任务执行相同规则，降低某个入口遗漏限制或套用旧规则的概率。'),
  translated(config, 53, 1377, '在多租户 SaaS 环境中，哪种现象最直接表明存在安全配置问题？',
    ['各环境均采用已记录的参考架构', '实际配置偏离基线，重新启用了不安全的默认设置', '使用统一的服务端授权机制', '采用已经加固的构建镜像'], 1,
    '配置漂移使不安全的默认值重新生效，即使最初部署时完成过加固，也需复核运行中的实际设置。'),
  translated(config, 55, 1429, '移动应用后端多次因部署差异产生不安全配置。长期看哪项措施更有效？',
    ['以安全默认为基线，并自动化执行和核验', '每次发布只核对人工清单', '依赖客户端提供的提示', '由开发人员逐次临时修补'], 0,
    '统一的安全基线确定了可接受状态，自动化使不同环境能够按同一规则部署和核对。'),
  translated(config, 58, 1507, '消息消费服务曾修复过错误配置。要在后续发布中及早发现同类回退，应采取哪项措施？',
    ['仅安排人工签字', '发布前只做性能测试', '跳过对不合规配置的检查', '在构建与交付流程中自动检查配置和策略要求'], 3,
    '在发布流程中核验配置，可以在不合规变更交付前发现问题。人工签字本身不说明实际配置符合要求。'),
  translated(config, 60, 1559, '某个无服务器函数发生过配置事件。如何让其他服务也能从此次复盘中受益？',
    ['只登记工单后关闭', '将曾频繁触发的告警全部静音', '更新相关服务共用的配置模式、控制和操作手册', '清除历史日志，重建指标基线'], 2,
    '把复盘发现落实到可复用的配置和运维流程，其他服务后续部署、检查和处置时才能用上这些经验。'),
]
