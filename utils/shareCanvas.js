// utils/shareCanvas.js
// 日程分享长图生成工具 - v1.4.0
// 使用微信原生 Canvas 2D API 实现长图生成（不依赖外部库）

/**
 * ShareCanvas 类
 * 支持生成日视图/周视图/月视图的分享长图
 */
class ShareCanvas {
  constructor() {
    this.canvas = null;
    this.ctx = null;
    this.canvasWidth = 750;   // 设计稿宽度（rpx转px时使用）
    this.canvasHeight = 0;    // 动态计算
    this.dpr = wx.getSystemInfoSync().pixelRatio || 2; // 设备像素比
    this.scaleFactor = this.dpr > 2 ? 0.5 : 1; // 缩放因子
  }

  /**
   * 初始化 Canvas
   */
  init(canvasId) {
    return new Promise((resolve, reject) => {
      const query = wx.createSelectorQuery();
      query.select(`#${canvasId}`)
        .fields({ node: true, size: true })
        .exec((res) => {
          if (!res[0] || !res[0].node) {
            return reject(new Error('Canvas 节点不存在'));
          }
          const canvasNode = res[0].node;
          const ctx = canvasNode.getContext('2d');
          this.canvas = canvasNode;
          this.ctx = ctx;

          // 设置画布尺寸
          canvasNode.width = res[0].width * this.dpr;
          canvasNode.height = res[0].height * this.dpr;
          ctx.scale(this.dpr, this.dpr);

          resolve(this);
        });
    });
  }

  /**
   * 生成日视图分享图
   * @param {Object} params - { activities, date, dateTitle, familyName, children }
   * @returns {Promise<string>} - 临时文件路径
   */
  async generateDayViewImage(params) {
    const { activities, date, dateTitle, familyName } = params;

    try {
      // 计算画布高度（动态）
      const headerHeight = 200;  // 头部区域
      const eventCardHeight = 140;  // 每张卡片高度
      const cardGap = 20;  // 卡片间距
      const footerHeight = 120;  // 底部留白+水印

      let totalEvents = (activities || []).length;
      if (totalEvents === 0) totalEvents = 1;  // 至少显示空状态
      const eventsAreaHeight = totalEvents * eventCardHeight + (totalEvents + 1) * cardGap;

      this.canvasHeight = headerHeight + eventsAreaHeight + footerHeight;

      // 设置数据到组件或页面（由调用者负责设置 canvas 高度）
      // 开始绘制
      await this._drawDayView({
        ...params,
        headerHeight,
        eventCardHeight,
        cardGap,
        footerHeight,
        totalEvents,
        canvasWidth: this.canvasWidth,
        canvasHeight: this.canvasHeight
      });

      // 导出为图片
      return await this.exportImage();

    } catch (err) {
      console.error('生成日视图图片失败:', err);
      throw err;
    }
  }

  /**
   * 绘制日视图内容（内部方法）
   */
  async _drawDayView(config) {
    const ctx = this.ctx;
    const { activities, dateTitle, familyName, headerHeight, eventCardHeight, cardGap, canvasWidth, canvasHeight } = config;

    // 清空画布
    ctx.clearRect(0, 0, canvasWidth, canvasHeight);

    // ===== 绘制背景 =====
    ctx.fillStyle = '#FAF6F0';
    this._drawRoundedRect(ctx, 0, 0, canvasWidth, canvasHeight, 24, true, false);

    // ===== 绘制头部区域 =====
    ctx.fillStyle = '#FFFFFF';
    this._drawRoundedRect(ctx, 20, 20, canvasWidth - 40, headerHeight - 40, 16, true, false);

    // 家庭名称
    ctx.fillStyle = '#A89E92';
    ctx.font = '24px -apple-system, PingFang SC';
    ctx.textAlign = 'left';
    ctx.fillText(familyName || '日程帮家庭', 48, 56);

    // 日期标题
    ctx.fillStyle = '#2C2A28';
    ctx.font = 'bold 44px -apple-system, PingFang SC';
    ctx.fillText(dateTitle || '今日日程', 48, 108);

    // 活动数量统计
    ctx.fillStyle = '#6B635A';
    ctx.font = '24px -apple-system, PingFang SC';
    const countText = `${(activities || []).length}项活动`;
    ctx.fillText(countText, 48, 160);

    // ===== 绘制活动卡片列表 =====
    let currentY = headerHeight + cardGap;
    const displayActivities = activities || [];

    if (displayActivities.length === 0) {
      // 空状态
      ctx.fillStyle = '#C9C0B5';
      ctx.font = '28px -apple-system, PingFang SC';
      ctx.textAlign = 'center';
      ctx.fillText('今天没有安排，享受阳光吧～', canvasWidth / 2, currentY + 60);
    } else {
      for (let i = 0; i < displayActivities.length; i++) {
        const activity = displayActivities[i];
        this._drawEventCard(ctx, activity, 30, currentY, canvasWidth - 60, eventCardHeight);
        currentY += eventCardHeight + cardGap;
      }
    }

    // ===== 绘制底部水印 =====
    ctx.fillStyle = '#C9C0B5';
    ctx.font = '22px -apple-system, PingFang SC';
    ctx.textAlign = 'center';
    ctx.fillText('来自「日程帮」小程序', canvasWidth / 2, canvasHeight - 50);
  }

  /**
   * 绘制单个活动卡片
   */
  _drawEventCard(ctx, activity, x, y, width, height) {
    // 卡片背景
    ctx.fillStyle = '#FFFFFF';
    this._drawRoundedRect(ctx, x, y, width, height, 12, true, false);

    // 阴影效果（简化版：用边框模拟）
    ctx.strokeStyle = 'rgba(44,42,40,0.06)';
    ctx.lineWidth = 1;
    this._drawRoundedRect(ctx, x, y, width, height, 12, false, true);

    // 时间
    const timeStr = `${activity.startTime || ''}${activity.endTime ? '-' + activity.endTime : ''}`;
    ctx.fillStyle = '#2C2A28';
    ctx.font = 'bold 26px -apple-system, PingFang SC';
    ctx.textAlign = 'left';
    ctx.fillText(timeStr, x + 24, y + 36);

    // 标题
    ctx.font = 'bold 30px -apple-system, PingFang SC';
    const maxTitleWidth = width - 180;
    let titleText = activity.title || '未命名活动';
    if (ctx.measureText(titleText).width > maxTitleWidth) {
      titleText = titleText.substring(0, 15) + '...';  // 简单截断
    }
    ctx.fillText(titleText, x + 24, y + 78);

    // 类型标签
    const typeBgColor = activity.typeBg || '#F3EDE4';
    const typeFgColor = activity.typeFg || '#6B635A';
    const typeIcon = activity.typeIcon || '';
    const typeName = activity.typeName || '';

    const tagText = `${typeIcon} ${typeName}`;
    const tagWidth = ctx.measureText(tagText).width + 32;

    ctx.fillStyle = typeBgColor;
    this._drawRoundedRect(ctx, x + 24, y + 100, Math.min(tagWidth, 200), 36, 18, true, false);

    ctx.fillStyle = typeFgColor;
    ctx.font = '22px -apple-system, PingFang SC';
    ctx.fillText(tagText, x + 40, y + 124);

    // 孩子名称（如果有）
    if (activity.childNames) {
      ctx.fillStyle = '#A89E92';
      ctx.font = '22px -apple-system, PingFang SC';
      ctx.fillText(activity.childNames, x + 24, y + height - 16);
    }
  }

  /**
   * 绘制圆角矩形
   * @param {CanvasRenderingContext2D} ctx
   * @param {number} x
   * @param {number} y
   * @param {number} w - 宽度
   * @param {number} h - 高度
   * @param {number} r - 圆角半径
   * @param {boolean} fill - 是否填充
   * @param {boolean} stroke - 是否描边
   */
  _drawRoundedRect(ctx, x, y, w, h, r, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.arcTo(x + w, y, x + w, y + r, r);
    ctx.lineTo(x + w, y + h - r);
    ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
    ctx.lineTo(x + r, y + h);
    ctx.arcTo(x, y + h, x, y + h - r, r);
    ctx.lineTo(x, y + r);
    ctx.arcTo(x, y, x + r, y, r);
    ctx.closePath();

    if (fill) ctx.fill();
    if (stroke) ctx.stroke();
  }

  /**
   * 导出为临时文件
   * @returns {Promise<string>} - 临时文件路径
   */
  async exportImage() {
    return new Promise((resolve, reject) => {
      setTimeout(() => {
        wx.canvasToTempFilePath({
          canvas: this.canvas,
          fileType: 'png',
          quality: 1,
          success: (res) => resolve(res.tempFilePath),
          fail: (err) => reject(err)
        });
      }, 300);  // 等待渲染完成
    });
  }

  /**
   * 保存图片到相册
   * @static
   * @param {string} filePath - 图片临时路径
   * @returns {Promise<boolean>}
   */
  static async saveToAlbum(filePath) {
    try {
      // 先请求权限
      const setting = await wx.getSetting();
      if (!setting['scope.writePhotosAlbum']) {
        // 引导用户开启权限
        const modalRes = await wx.showModal({
          title: '需要相册权限',
          content: '保存图片需要您授权相册权限，是否前往设置？',
          confirmText: '去设置'
        });
        if (!modalRes.confirm) {
          throw new Error('用户拒绝授权');
        }
        await wx.openSetting();
      }

      await wx.saveImageToPhotosAlbum({
        filePath,
        success: () => resolve(true),
        fail: (err) => {
          if (err.errMsg.indexOf('auth deny') >= 0 || err.errMsg.indexOf('auth denied') >= 0) {
            throw new Error('您拒绝了相册权限，请在设置中开启');
          }
          throw err;
        }
      });

      return true;
    } catch (err) {
      console.error('保存相册失败:', err);
      throw err;
    }
  }

  /**
   * 分享给微信好友
   * @static
   * @param {string} filePath - 图片临时路径
   * @returns {Promise<void>}
   */
  static async shareToFriend(filePath) {
    return new Promise((resolve, reject) => {
      wx.shareFileMessage({
        fileName: `日程帮_${new Date().toLocaleDateString()}.png`,
        filePath,
        success: resolve,
        fail: reject
      });
    });
  }
}

module.exports = ShareCanvas;
