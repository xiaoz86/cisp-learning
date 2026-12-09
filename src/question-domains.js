const patterns = {
  ai: [/人工智能|机器学习|大语言模型|模型漂移|训练数据|提示词|模型投毒/],
  ics: [/工业控制|工控|工业现场|SCADA|\bPLC\b|工业生产控制/i],
  information: [/内容安全|有害信息|虚假信息|信息内容|内容审核|内容过滤|深度合成|内容凭证/],
  cloud: [/云计算|云平台|云服务|公有云|混合云|\b(?:IaaS|PaaS|SaaS)\b|云上/i],
  continuity: [/业务连续性|业务影响分析|恢复点目标|恢复时间目标|灾难恢复|备份恢复|异地备份|灾备|容灾|\b(?:RPO|RTO|BIA|BCP|DRP)\b/i],
  regulation: [/网络安全法|个人信息保护法|数据安全法|密码法|关键信息基础设施|等级保护|等保|合规要求|国家标准/],
  software: [/软件开发|软件安全|源代码|代码审计|安全编码|软件发布|安全开发|跨站脚本|SQL\s*注入|应用程序漏洞/i],
  environment: [/物理访问|机房|门禁|环境安全|操作系统安全|主机加固|恶意代码防护|数据库安全/],
  data: [/数据脱敏|数据分类分级|数据生命周期|数据泄露防护|数据销毁|数据出境|存储介质|个人敏感信息/],
  networks: [/防火墙|边界防护|网络分区|入侵检测|通信安全|路由|\b(?:TCP|UDP|VLAN|VPN|IPsec|WAF)\b|网络协议/i],
  support: [/密码算法|密码技术|密钥|数字签名|公钥|身份鉴别|身份认证|口令|访问控制|最小权限|授权管理|哈希|\b(?:PKI|MAC|RBAC|BLP|CA)\b/i],
  operations: [/安全运维|安全运营|安全工程|安全事件|应急响应|安全监测|日志|配置变更|变更管理|漏洞管理|补丁管理|安全测试/],
  management: [/风险管理|风险评估|\bISMS\b|信息安全管理|安全策略|安全政策|安全审核|管理制度|职责分离|安全培训|安全审计|安全管理体系/i],
  foundations: [/安全属性|安全保障|职业道德|保密性|机密性|完整性|可用性|不可否认性|安全原则|纵深防御|信息系统安全/],
};

// Source labels at this level describe a likely domain, independently of answer review.
export function importedDomainId(question) {
  if (question.domainId) return question.domainId;
  const documentDomain = question.alsoIn?.find(ref => ref.domainId)?.domainId;
  if (documentDomain) return documentDomain;
  if (!question.options.length) return '';
  const prompt = question.prompt.normalize('NFKC');
  // The title takes priority when the explanation introduces additional concepts.
  const matches = Object.entries(patterns).filter(([, terms]) => terms.some(term => term.test(prompt)));
  return matches[0]?.[0] ?? '';
}
