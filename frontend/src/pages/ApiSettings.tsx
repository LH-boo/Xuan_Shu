import { Link } from 'react-router-dom'
import { KeyRound, ShieldCheck } from 'lucide-react'

import { PageHeader } from '@/components/PageHeader'
import { StatusPill } from '@/components/StatusPill'

export default function ApiSettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="API 管理" subtitle="服务商密钥与调用状态统一收敛在模型广场维护" />

      <div className="grid gap-4 lg:grid-cols-[1.3fr_1fr]">
        <div className="panel">
          <div className="panel-header">
            <p className="text-sm text-parchment">密钥与接口</p>
            <StatusPill tone="jade">后端加密存储</StatusPill>
          </div>
          <div className="space-y-4 px-5 py-5 text-sm text-slateblue">
            <p className="leading-7">
              API Key 只在后端以 Fernet 加密后写入数据库，前端任何接口都只返回掩码结果。
              新增、删除服务商以及连通性测试，统一在
              <Link to="/models" className="mx-1 text-jade-soft hover:underline">
                模型广场
              </Link>
              中完成。
            </p>
            <div className="rounded border border-subtle bg-ink-900/50 px-4 py-3 font-mono text-xs text-slateblue/80">
              POST /api/v1/models/test
              <br />
              GET&nbsp; /api/v1/models
            </div>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <p className="text-sm text-parchment">安全约束</p>
            <ShieldCheck size={15} className="text-jade" strokeWidth={1.6} />
          </div>
          <ul className="space-y-3 px-5 py-5 text-xs leading-6 text-slateblue">
            <li>· 前端不直接访问数据库或模型厂商</li>
            <li>· 密钥不写入日志与前端响应</li>
            <li>· 模型调用统一经过网关，记录耗时与用量</li>
            <li>· 资源查询校验归属关系</li>
          </ul>
        </div>
      </div>

      <div className="panel flex items-center gap-3 px-5 py-4 text-xs text-slateblue">
        <KeyRound size={15} strokeWidth={1.6} className="text-gold" />
        提示：更换 SECRET_KEY 会导致已保存的密钥无法解密，需要重新录入。
      </div>
    </div>
  )
}
