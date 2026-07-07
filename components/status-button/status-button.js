// components/status-button/status-button.js
// 活动状态确认按钮组件 - v1.4.0

const { ACTIVITY_STATUS, STATUS_ACTIONS } = require('../../utils/constants');

Component({
  /**
   * 组件属性列表
   */
  properties: {
    // 活动ID（必填）
    activityId: {
      type: String,
      value: ''
    },
    // 当前日期（重复活动必填）
    date: {
      type: String,
      value: ''
    },
    // 当前状态（active/completed/cancelled/postponed）
    currentStatus: {
      type: String,
      value: 'active'
    },
    // 是否为重复活动
    isRepeatActivity: {
      type: Boolean,
      value: false
    },
    // 是否显示取消按钮（默认显示，可设为 false 隐藏）
    showCancelBtn: {
      type: Boolean,
      value: true
    },
    // 尺寸：normal / small
    size: {
      type: String,
      value: 'normal'
    },
    // 家庭ID（用于调用云函数）
    familyId: {
      type: String,
      value: ''
    },
    // 家庭Token
    familyToken: {
      type: String,
      value: ''
    }
  },

  /**
   * 组件初始数据
   */
  data: {
    showConfirm: false,
    confirmType: '',        // 'complete' | 'cancel' | 'reschedule'
    confirmTitle: '',
    confirmSubtitle: '',
    confirmOptions: [],     // 操作选项列表
    showReward: false,       // 完成奖励动画
    lastTapTime: 0,         // 防抖时间戳
    isLoading: false         // 防止重复提交
  },

  /**
   * 生命周期方法
   */
  lifetimes: {
    attached() {
      // 可以在这里初始化数据
    }
  },

  /**
   * 组件方法列表
   */
  methods: {
    /**
     * 点击"完成"按钮
     * 防误触：300ms 防抖 + 确认浮层（可选）
     */
    onComplete() {
      if (this.data.isLoading) return;
      const now = Date.now();
      if (now - this.data.lastTapTime < 300) return;  // 防抖
      this.setData({ lastTapTime: now });

      // 如果已经是完成状态，不处理
      if (this.properties.currentStatus === 'completed') return;

      // 直接完成（不需要二次确认，但可以加轻量提示）
      this.executeAction('complete');
    },

    /**
     * 点击"取消"按钮
     * 弹出3选1或2选1选项框
     */
    onCancel() {
      if (this.data.isLoading) return;
      const now = Date.now();
      if (now - this.data.lastTapTime < 300) return;  // 防抖
      this.setData({ lastTapTime: now });

      // 如果已取消/改期中，不处理
      if (this.properties.currentStatus === 'cancelled') return;

      // 根据是否为重复活动，显示不同选项
      const options = this.properties.isRepeatActivity
        ? STATUS_ACTIONS.repeatCancel   // 3选1：仅改期 / 仅取消 / 增加补课
        : STATUS_ACTIONS.singleCancel;  // 2选1：改期 / 删除

      this.setData({
        showConfirm: true,
        confirmType: 'cancel',
        confirmTitle: this.properties.isRepeatActivity ? '选择操作方式' : '如何处理此活动？',
        confirmSubtitle: this.properties.isRepeatActivity && this.properties.date
          ? `当前活动日期：${this.properties.date}`
          : '',
        confirmOptions: options
      });
    },

    /**
     * 用户选择了某个选项
     */
    onConfirmOption(e) {
      const { value } = e.currentTarget.dataset;
      this.setData({ showConfirm: false });

      switch (value) {
        case 'reschedule':
          // 改期：触发改期流程
          this.executeAction('reschedule');
          break;
        case 'delete':
          // 删除活动（一次性活动的删除选项）
          wx.showModal({
            title: '确定要删除此活动吗？',
            content: '删除后无法恢复',
            confirmText: '删除',
            confirmColor: '#E8587C',
            success: (res) => {
              if (res.confirm) {
                this.triggerEvent('delete', { activityId: this.properties.activityId });
              }
            }
          });
          break;
        case 'single':
          // 仅取消本次
          this.executeAction('cancel', { scope: 'single' });
          break;
        case 'add':
          // 增加补课
          this.executeAction('cancel', { scope: 'add' });
          break;
        default:
          console.warn('未知选项:', value);
      }
    },

    /**
     * 关闭确认浮层
     */
    onCloseConfirm() {
      this.setData({ showConfirm: false });
    },

    /**
     * 执行实际的状态变更操作（调用云函数）
     * @param {string} action - complete | cancel | reschedule
     * @param {object} extraParams - 额外参数（如 scope、newDate 等）
     */
    async executeAction(action, extraParams = {}) {
      if (this.data.isLoading) return;
      this.setData({ isLoading: true });

      try {
        wx.showLoading({ title: action === 'complete' ? '打卡中...' : '处理中...', mask: true });

        const params = {
          familyId: this.properties.familyId,
          familyToken: this.properties.familyToken,
          activityId: this.properties.activityId,
          action,
          ...extraParams
        };

        // 如果有日期信息（重复活动），带上
        if (this.properties.date) {
          params.date = this.properties.date;
        }

        // 调用云函数
        const res = await wx.cloud.callFunction({
          name: 'updateActivityStatus',
          data: params
        });

        wx.hideLoading();

        if (res.result.code !== 0) {
          throw new Error(res.result.msg || '操作失败');
        }

        // ===== 处理成功反馈 =====
        switch (action) {
          case 'complete':
            // 显示奖励效果
            this.setData({ showReward: true });
            setTimeout(() => this.setData({ showReward: false }), 2000);

            // 触发父组件事件
            this.triggerEvent('complete', {
              activityId: this.properties.activityId,
              date: this.properties.date,
              newStatus: 'completed'
            });

            // 轻量 Toast
            wx.showToast({
              title: '✅ 打卡成功！太棒了！',
              icon: 'none',
              duration: 1500
            });
            break;

          case 'cancel':
          case 'reschedule':
            // 触发父组件事件
            this.triggerEvent('cancel', {
              activityId: this.properties.activityId,
              date: this.properties.date,
              scope: extraParams.scope || '',
              action,
              message: res.result.data.message
            });

            // 安慰效果的提示
            let cancelMsg = '已处理';
            if (action === 'cancel' && extraParams.scope === 'single') {
              cancelMsg = `已取消 ${this.properties.date || ''} 的活动`;
            } else if (action === 'cancel' && extraParams.scope === 'add') {
              cancelMsg = res.result.data.message || '已增加补课';
            } else if (action === 'reschedule') {
              cancelMsg = res.result.data.message || '请选择新日期';
            }

            wx.showToast({
              title: cancelMsg,
              icon: 'none',
              duration: 1500
            });
            break;
        }

      } catch (err) {
        wx.hideLoading();
        console.error('状态更新失败:', err);

        wx.showToast({
          title: err.message || '操作失败，请重试',
          icon: 'none',
          duration: 2000
        });
      } finally {
        this.setData({ isLoading: false });
      }
    }
  }
});
