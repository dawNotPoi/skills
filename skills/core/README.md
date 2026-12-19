# Core

[skill-router](skill-router/SKILL.md) selects the next useful capability and
preserves task context. It does not implement application features, grant tool
permissions, or require a multi-agent runtime.

[better-search](better-search/SKILL.md) 面向公开资料检索、技术选型和原文核验。
内置搜索脚本需要 Node.js 20.3+，使用示例见[操作指南](better-search/references/search.md)。

[interactive-learning](interactive-learning/SKILL.md) preserves a stable learning
roadmap while allowing deep follow-up questions. It manages current position,
question branches, return points, parking-lot topics, checkpoints, and active
recall without replacing domain-specific evidence or implementation skills.

[eli5](eli5/SKILL.md) 用 HTML 图解给初学者讲清一个主题。
[grilling](grilling/SKILL.md) 通过分轮追问帮用户厘清计划中的决定。

The repository catalog lives in [INDEX.md](../INDEX.md). Use the host's registry
when the router is installed without the rest of this repository.
