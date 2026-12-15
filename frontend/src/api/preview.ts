const dates = { created_at: '2026-01-01T08:00:00Z', updated_at: '2026-01-01T08:00:00Z' }
const agent = {
  ...dates, id: 1, name: '库存助手', description: '根据商品编码查询库存，给出补货建议。',
  system_prompt: '先核对商品编码，再查询库存。若缺少数据，请说明原因。', enabled: true,
  model_id: 1, skill_ids: [1], tool_ids: [1],
}
export const previewData: Record<string, unknown> = {
  '/agents': [agent], '/agents/1': agent,
  '/models/available': [{ id: 1, provider_id: 1, model_name: 'qwen3-8b', display_name: 'Qwen3-8B · 示例', model_type: 'chat', context_length: 32768, default_temperature: 0.7, enabled: true }],
  '/skills': [{ ...dates, id: 1, name: '库存分析', description: '比较可用数量与补货线', content: '按商品编码汇总库存，低于补货线时提醒运营人员。', enabled: true }],
  '/mcp/servers': [{ ...dates, id: 1, name: '库存服务 · 示例', transport: 'http', url: 'https://example.invalid/mcp', command: '', args: [], enabled: true, status: 'connected', last_error: '',
    tools: [{ id: 1, name: 'get_stock', description: '查询可用库存', enabled: true, input_schema: { type: 'object', properties: { sku: { type: 'string' } } } }] }],
}
