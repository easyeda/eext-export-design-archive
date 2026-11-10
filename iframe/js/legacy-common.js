/**
 * @module legacy-common
 * @description 为旧版导出页面提供宿主国际化入口，保留无法翻译时的原文。
 */
// 旧版页面共用的视口与主题入口，只影响当前 iframe 文档。
const legacyViewport = document.createElement('meta');
legacyViewport.name = 'viewport';
legacyViewport.content = 'width=device-width, initial-scale=1.0';
const legacyStyles = document.createElement('link');
legacyStyles.rel = 'stylesheet';
legacyStyles.href = '/iframe/css/legacy-export.css';
document.head.append(legacyViewport, legacyStyles);
var edaObj = typeof eda !== 'undefined' ? eda : window.parent && window.parent.eda;
/**
 * 根据宿主语言翻译文案并填充位置参数。
 * @param {string} tag - 翻译键或原文。
 * @param {...unknown} args - 按位置替换的参数。
 * @returns {string} 翻译结果；没有国际化服务时返回原文。
 */
function t(tag, ...args) {
	if (edaObj && edaObj.sys_I18n) return edaObj.sys_I18n.text(tag, undefined, undefined, ...args);
	return tag;
}

/**
 * 按宿主主版本选择工程或库的旧版文件扩展名。
 * @param {string} base - 基础扩展名，工程为 epro，库为 elibz。
 * @returns {Promise<string>} 带点的文件格式，V3 及以上添加数字二。
 */
async function legacyFileFormat(base) {
	const version = await edaObj.sys_Environment.getEditorCurrentVersion();
	return '.' + base + (Number(version.split('.')[0]) >= 3 ? '2' : '');
}
