import XLSX from 'xlsx';

const rows = [
  {
    平台: '百度营销',
    账号: 'example@example.com',
    密码: '请替换为真实密码',
    启用状态: '否',
    账号识别名: '百度示例店铺',
    店铺名: '示例店铺',
    负责人: '',
    备注: '示例行，不要填真实信息后提交到 GitHub',
  },
  {
    平台: '小红书',
    账号: '扫码登录账号备注',
    密码: '',
    启用状态: '否',
    账号识别名: '小红书扫码示例',
    店铺名: '',
    负责人: '',
    备注: '扫码平台可使用人工扫码登录',
  },
];

const headers = ['平台', '账号', '密码', '启用状态', '账号识别名', '店铺名', '负责人', '备注'];
const workbook = XLSX.utils.book_new();
const worksheet = XLSX.utils.json_to_sheet(rows, { header: headers });

XLSX.utils.book_append_sheet(workbook, worksheet, '账号模板');
XLSX.writeFile(workbook, '账号模板.xlsx');

console.log('已生成本地账号模板：账号模板.xlsx');
