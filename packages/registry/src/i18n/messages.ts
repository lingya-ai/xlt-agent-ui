// 来源字典的增量转换；后续直接维护此双语数据
export const messages = {
  "agent-goal-bar": {
    "label": {
      "locales": {
        "zh": "目标",
        "en": "Goal"
      }
    },
    "edit": {
      "locales": {
        "zh": "编辑目标",
        "en": "Edit goal"
      }
    },
    "editDescription": {
      "locales": {
        "zh": "修改目标内容，保存后生效",
        "en": "Edit the objective and save to apply changes"
      }
    }
  },
  "agent-goal-clear": {
    "failed": {
      "locales": {
        "zh": "清除目标失败，超时后请刷新确认结果",
        "en": "Failed to clear goal; after a timeout, refresh to confirm the result"
      }
    },
    "title": {
      "locales": {
        "zh": "清除目标",
        "en": "Clear goal"
      }
    },
    "description": {
      "locales": {
        "zh": "清除后会保留目标历史，待处理的人工请求将失效，已经准入的执行轮可能继续至结束",
        "en": "History is retained and pending requests become invalid; an admitted round may still finish"
      }
    },
    "cancel": {
      "locales": {
        "zh": "取消",
        "en": "Cancel"
      }
    },
    "confirm": {
      "locales": {
        "zh": "清除",
        "en": "Clear"
      }
    },
    "cleared": {
      "locales": {
        "zh": "目标已清除",
        "en": "Goal cleared"
      }
    }
  },
  "agent-goal-details": {
    "title": {
      "locales": {
        "zh": "目标详情与历史",
        "en": "Goal details and history"
      }
    },
    "description": {
      "locales": {
        "zh": "查看目标状态和执行历史",
        "en": "View goal status and execution history"
      }
    },
    "disabled": {
      "locales": {
        "zh": "自动续跑未启用",
        "en": "Automatic continuation is disabled"
      }
    },
    "edit": {
      "locales": {
        "zh": "编辑目标",
        "en": "Edit goal"
      }
    },
    "noCurrent": {
      "locales": {
        "zh": "当前没有目标",
        "en": "No current goal"
      }
    },
    "failed": {
      "locales": {
        "zh": "读取失败，已显示的内容可能不是最新状态",
        "en": "Loading failed; displayed content may be outdated"
      }
    },
    "retry": {
      "locales": {
        "zh": "重试",
        "en": "Retry"
      }
    },
    "history": {
      "locales": {
        "zh": "目标历史",
        "en": "Goal history"
      }
    },
    "blockedReason": {
      "locales": {
        "zh": "受阻原因",
        "en": "Blocked reason"
      }
    },
    "limit": {
      "locales": {
        "zh": "显示最近 20 条记录",
        "en": "Showing the latest 20 records"
      }
    },
    "noHistory": {
      "locales": {
        "zh": "暂无目标历史",
        "en": "No goal history"
      }
    },
    "cleared": {
      "locales": {
        "zh": "已清除",
        "en": "Cleared"
      }
    },
    "replaced": {
      "locales": {
        "zh": "已替换",
        "en": "Replaced"
      }
    },
    "current": {
      "locales": {
        "zh": "当前记录",
        "en": "Current record"
      }
    }
  },
  "agent-goal-form": {
    "failed": {
      "locales": {
        "zh": "保存目标失败",
        "en": "Failed to save goal"
      }
    },
    "refreshHint": {
      "locales": {
        "zh": "超时后请刷新确认结果，草稿已保留",
        "en": "After a timeout, refresh to confirm the result; your draft is preserved"
      }
    },
    "objective": {
      "locales": {
        "zh": "目标内容",
        "en": "Objective"
      }
    },
    "characterCount": {
      "locales": {
        "zh": "{{count}} / 4000 字",
        "en": "{{count}} / 4000 characters"
      },
      "insert": true
    },
    "objectiveRequired": {
      "locales": {
        "zh": "请输入目标内容",
        "en": "Enter an objective"
      }
    },
    "objectiveTooLong": {
      "locales": {
        "zh": "目标不能超过 4000 字",
        "en": "Objective must be at most 4000 characters"
      }
    },
    "cancel": {
      "locales": {
        "zh": "取消",
        "en": "Cancel"
      }
    },
    "save": {
      "locales": {
        "zh": "保存",
        "en": "Save"
      }
    },
    "saving": {
      "locales": {
        "zh": "保存中",
        "en": "Saving"
      }
    },
    "saved": {
      "locales": {
        "zh": "目标已保存",
        "en": "Goal saved"
      }
    }
  },
  "agent-goal-status": {
    "complete": {
      "locales": {
        "zh": "已完成",
        "en": "Complete"
      }
    },
    "blocked": {
      "locales": {
        "zh": "已阻塞",
        "en": "Blocked"
      }
    },
    "paused": {
      "locales": {
        "zh": "已暂停",
        "en": "Paused"
      }
    },
    "armed": {
      "locales": {
        "zh": "已激活",
        "en": "Armed"
      }
    },
    "disarmed": {
      "locales": {
        "zh": "等待恢复",
        "en": "Waiting to resume"
      }
    }
  },
  "agent-goal-toggle": {
    "failed": {
      "locales": {
        "zh": "目标操作失败",
        "en": "Goal operation failed"
      }
    },
    "refreshHint": {
      "locales": {
        "zh": "操作超时后请刷新确认目标状态",
        "en": "After a timeout, refresh to confirm the goal status"
      }
    },
    "pause": {
      "locales": {
        "zh": "暂停目标",
        "en": "Pause goal"
      }
    },
    "resume": {
      "locales": {
        "zh": "恢复目标",
        "en": "Resume goal"
      }
    },
    "paused": {
      "locales": {
        "zh": "目标已暂停",
        "en": "Goal paused"
      }
    },
    "resumed": {
      "locales": {
        "zh": "目标已恢复",
        "en": "Goal resumed"
      }
    }
  },
  "agent-model-selector": {
    "placeholder": {
      "locales": {
        "en": "Select model...",
        "zh": "请选择模型..."
      }
    },
    "searchMaker": {
      "locales": {
        "en": "Search makers...",
        "zh": "搜索厂商..."
      }
    },
    "noMakers": {
      "locales": {
        "en": "No makers available",
        "zh": "暂无厂商"
      }
    },
    "searchModel": {
      "locales": {
        "en": "Search models...",
        "zh": "搜索模型..."
      }
    },
    "noModels": {
      "locales": {
        "en": "No models available",
        "zh": "暂无模型"
      }
    },
    "thinking": {
      "locales": {
        "en": "Thinking",
        "zh": "深度思考"
      }
    },
    "alwaysOnBadge": {
      "locales": {
        "en": "Always on",
        "zh": "常开"
      }
    },
    "alwaysOnHint": {
      "locales": {
        "en": "Always-on reasoning model",
        "zh": "该模型默认常开深度思考"
      }
    },
    "on": {
      "locales": {
        "en": "On",
        "zh": "开启"
      }
    },
    "off": {
      "locales": {
        "en": "Off",
        "zh": "关闭"
      }
    },
    "thinkingLevelLabel": {
      "locales": {
        "en": "Thinking level",
        "zh": "思考等级"
      }
    },
    "levels": {
      "MINIMAL": {
        "locales": {
          "en": "Minimal",
          "zh": "极简"
        }
      },
      "LOW": {
        "locales": {
          "en": "Low",
          "zh": "低"
        }
      },
      "MEDIUM": {
        "locales": {
          "en": "Medium",
          "zh": "中"
        }
      },
      "HIGH": {
        "locales": {
          "en": "High",
          "zh": "高"
        }
      },
      "XHIGH": {
        "locales": {
          "en": "Extra High",
          "zh": "超高"
        }
      },
      "MAX": {
        "locales": {
          "en": "Max",
          "zh": "极限"
        }
      }
    }
  },
  "agents-chat": {
    "sendMessageFailed": {
      "locales": {
        "en": "Failed to send message, please try again later",
        "zh": "发送消息失败，请稍后重试"
      }
    },
    "steerFallbackQueued": {
      "locales": {
        "en": "Sent, but it couldn't be inserted into the current run; it will run in queue order",
        "zh": "已发送，但无法插入当前执行，将按排队顺序执行"
      }
    },
    "startConversation": {
      "locales": {
        "en": "Start conversation",
        "zh": "开始对话"
      }
    },
    "startConversationDesc": {
      "locales": {
        "en": "Type a message below to start chatting",
        "zh": "在下方输入框中输入消息开始聊天"
      }
    },
    "configUnavailableTitle": {
      "locales": {
        "en": "AI assistant unavailable",
        "zh": "AI 助手不可用"
      }
    },
    "configUnavailableDescription": {
      "locales": {
        "en": "The AI assistant configuration could not be loaded. Please try again later",
        "zh": "无法加载 AI 助手配置，请稍后重试"
      }
    },
    "retryConfig": {
      "locales": {
        "en": "Try again",
        "zh": "重试"
      }
    },
    "streamTransportPreferenceSaveFailed": {
      "locales": {
        "en": "Unable to save the reply transport preference",
        "zh": "无法保存回复传输协议偏好"
      }
    },
    "planApprovalFailed": {
      "locales": {
        "en": "Failed to submit plan approval, please try again",
        "zh": "提交计划审批失败，请稍后重试"
      }
    },
    "awaitingUserActionWarning": {
      "locales": {
        "en": "The assistant is waiting for your response. Please respond above or stop the current run first",
        "zh": "智能体正在等待你的操作，请先完成上方提示或停止当前执行"
      }
    },
    "awaitingUserInputWarning": {
      "locales": {
        "en": "The assistant is waiting for your answer. Please answer the question above or stop the current run first",
        "zh": "智能体正在等待你的回答，请先回答上方提问或停止当前执行"
      }
    },
    "awaitingPlanApprovalWarning": {
      "locales": {
        "en": "The assistant is waiting for your plan approval. Please approve, reject, or stop the current run first",
        "zh": "智能体正在等待你审批计划，请先审批或停止当前执行"
      }
    },
    "resumePlanApprovedQuery": {
      "locales": {
        "en": "Plan approved. Please start executing the plan immediately.",
        "zh": "已批准计划，请立即按计划开始执行。"
      }
    },
    "resumePlanApprovedWithNoteQuery": {
      "locales": {
        "en": "Plan approved. Please execute the plan with the following note:\n{{feedback}}",
        "zh": "已批准计划，请按计划并结合以下补充说明开始执行：\n{{feedback}}"
      },
      "insert": true
    },
    "resumePlanRevisionWithFeedbackQuery": {
      "locales": {
        "en": "Please revise the plan based on the following feedback and submit it for approval again:\n{{feedback}}",
        "zh": "请根据以下修改意见修订计划并重新提交审批：\n{{feedback}}"
      },
      "insert": true
    },
    "resumePlanRevisionQuery": {
      "locales": {
        "en": "Please revise the plan and submit it for approval again.",
        "zh": "请修订计划并重新提交审批。"
      }
    },
    "resumePlanContinuationUnavailable": {
      "locales": {
        "en": "This plan can no longer be resumed. Please refresh or send a new message.",
        "zh": "原计划已无法继续恢复，请刷新后重试或直接发送新消息"
      }
    }
  },
  "agents-chat-async-tasks": {
    "title": {
      "locales": {
        "en": "Async tasks ({{count}})",
        "zh": "异步任务（{{count}}）"
      },
      "insert": true
    },
    "notificationStatusLabel": {
      "locales": {
        "en": "Agent notification",
        "zh": "Agent 通知"
      }
    },
    "trackingSuspended": {
      "locales": {
        "en": "Tracking paused",
        "zh": "状态跟踪已暂停"
      }
    },
    "trackingPaused": {
      "locales": {
        "en": "Tracking paused",
        "zh": "跟踪暂停"
      }
    },
    "notificationFailed": {
      "locales": {
        "en": "Notification failed",
        "zh": "通知失败"
      }
    },
    "taskStatuses": {
      "SUBMITTING": {
        "locales": {
          "en": "Submitting",
          "zh": "提交中"
        }
      },
      "PENDING": {
        "locales": {
          "en": "Pending",
          "zh": "等待执行"
        }
      },
      "RUNNING": {
        "locales": {
          "en": "Running",
          "zh": "执行中"
        }
      },
      "COMPLETED": {
        "locales": {
          "en": "Completed",
          "zh": "已完成"
        }
      },
      "FAILED": {
        "locales": {
          "en": "Failed",
          "zh": "失败"
        }
      },
      "CANCELLED": {
        "locales": {
          "en": "Cancelled",
          "zh": "已取消"
        }
      }
    },
    "notificationStatuses": {
      "WAITING": {
        "locales": {
          "en": "Waiting for result",
          "zh": "等待结果"
        }
      },
      "PENDING": {
        "locales": {
          "en": "Pending delivery",
          "zh": "待投递"
        }
      },
      "QUEUED": {
        "locales": {
          "en": "Waiting for consumption",
          "zh": "等待消费"
        }
      },
      "DELIVERED": {
        "locales": {
          "en": "Consumed",
          "zh": "已消费"
        }
      },
      "FAILED": {
        "locales": {
          "en": "Failed",
          "zh": "失败"
        }
      },
      "NOT_REQUIRED": {
        "locales": {
          "en": "Not required",
          "zh": "无需通知"
        }
      }
    }
  },
  "agents-chat-conversation-schedules": {
    "title": {
      "locales": {
        "zh": "定时调度",
        "en": "Scheduled tasks"
      }
    },
    "enabled": {
      "locales": {
        "zh": "{{count}} 个激活",
        "en": "{{count}} active"
      },
      "insert": true
    },
    "paused": {
      "locales": {
        "zh": "{{count}} 个暂停",
        "en": "{{count}} paused"
      },
      "insert": true
    },
    "open": {
      "locales": {
        "zh": "打开定时调度",
        "en": "Open scheduled tasks"
      }
    }
  },
  "agents-chat-input": {
    "planMode": {
      "locales": {
        "en": "Plan",
        "zh": "计划"
      }
    },
    "planModeDescription": {
      "locales": {
        "en": "Draft an execution plan for your approval before running",
        "zh": "先起草执行计划，经你审批后再动手执行"
      }
    },
    "planModePlaceholder": {
      "locales": {
        "en": "Plan mode: describe your goal and I will draft a plan for your approval first",
        "zh": "计划模式：描述你的目标，AI 将先起草执行方案等待你审批"
      }
    },
    "goalMode": {
      "locales": {
        "en": "Goal",
        "zh": "目标"
      }
    },
    "goalDisabledByPlanSkill": {
      "locales": {
        "en": "Selected skill requires planning first and cannot create a goal at the same time",
        "zh": "所选技能需先规划，不能同时创建目标"
      }
    },
    "goalDisabledByActiveGoal": {
      "locales": {
        "en": "An active goal is already running",
        "zh": "当前已有进行中的目标"
      }
    },
    "goalExitedByPlanSkill": {
      "locales": {
        "en": "Exited goal mode: selected skill requires planning first",
        "zh": "已退出目标模式：所选技能需先规划"
      }
    },
    "disablePlanMode": {
      "locales": {
        "en": "Turn off plan mode",
        "zh": "关闭计划模式"
      }
    },
    "planModeLockedBySkill": {
      "locales": {
        "en": "Plan mode is enabled by the selected skill; remove the skill to exit",
        "zh": "当前已选技能要求计划模式，移除对应技能后自动退出"
      }
    },
    "disableGoalMode": {
      "locales": {
        "en": "Turn off goal mode",
        "zh": "关闭目标模式"
      }
    },
    "modeForNextMessage": {
      "locales": {
        "en": "Collaboration mode",
        "zh": "协作模式"
      }
    },
    "planApprovalDockTitle": {
      "locales": {
        "en": "Plan awaiting approval",
        "zh": "待审批计划"
      }
    },
    "planApprovalDockRemaining": {
      "locales": {
        "en": "{{duration}} left",
        "zh": "剩余 {{duration}}"
      },
      "insert": true
    },
    "planApprovalDockTimeout": {
      "locales": {
        "en": "Approval timed out",
        "zh": "审批已超时"
      }
    },
    "planApprovalDockLocate": {
      "locales": {
        "en": "Locate plan",
        "zh": "定位到计划"
      }
    },
    "planApprovalDockApprove": {
      "locales": {
        "en": "Approve & run",
        "zh": "批准执行"
      }
    },
    "planApprovalDockApproveWithNote": {
      "locales": {
        "en": "Approve with note",
        "zh": "附带说明批准"
      }
    },
    "planApprovalDockSubmitting": {
      "locales": {
        "en": "Submitting...",
        "zh": "提交中..."
      }
    },
    "planApprovalFeedbackPlaceholder": {
      "locales": {
        "en": "Type a note: press Enter to request changes, or click Approve with note above...",
        "zh": "输入说明后回车退回修改计划，或点击上方「附带说明批准」直接执行..."
      }
    },
    "planApprovalSendFeedback": {
      "locales": {
        "en": "Send revision feedback",
        "zh": "提交修改意见"
      }
    },
    "planApprovalEndedNotice": {
      "locales": {
        "en": "Plan approval has ended; your unsent text has been preserved.",
        "zh": "当前计划审批已结束，已为你保留未发送内容"
      }
    },
    "userInputDockTitle": {
      "locales": {
        "en": "Question awaiting answer",
        "zh": "待回答提问"
      }
    },
    "userInputDockQuestionCount": {
      "locales": {
        "en": "{{count}} questions",
        "zh": "共 {{count}} 题"
      },
      "insert": true
    },
    "userInputDockConfirmed": {
      "locales": {
        "en": "{{confirmed}}/{{count}} confirmed",
        "zh": "已确认 {{confirmed}}/{{count}}"
      },
      "insert": true
    },
    "userInputDockRemaining": {
      "locales": {
        "en": "{{duration}} left",
        "zh": "剩余 {{duration}}"
      },
      "insert": true
    },
    "userInputDockTimeout": {
      "locales": {
        "en": "Question timed out",
        "zh": "提问已超时"
      }
    },
    "userInputDockLocate": {
      "locales": {
        "en": "Locate question",
        "zh": "定位到提问"
      }
    },
    "userInputAnswerPlaceholder": {
      "locales": {
        "en": "Type your answer to the question above and press Enter to submit, or select an option above...",
        "zh": "直接输入对上方提问的回复并回车提交，或在上方选择预设选项..."
      }
    },
    "userInputMultiAnswerPlaceholder": {
      "locales": {
        "en": "Text typed here is submitted as an overall supplement answering all questions; press Enter to submit, or answer each question above...",
        "zh": "此处输入将作为整体补充说明回答全部问题并回车提交，也可在上方逐题选择..."
      }
    },
    "userInputSendAnswer": {
      "locales": {
        "en": "Submit answer",
        "zh": "提交回答"
      }
    },
    "userInputEndedNotice": {
      "locales": {
        "en": "The pending question has ended; your unsent text has been preserved.",
        "zh": "当前待回答提问已结束，已为你保留未发送内容"
      }
    },
    "userInputSubmitFailed": {
      "locales": {
        "en": "Failed to submit answer",
        "zh": "提交回答失败"
      }
    },
    "openMenu": {
      "locales": {
        "en": "Actions and capabilities (/)",
        "zh": "操作与能力（/）"
      }
    },
    "submitWithSteer": {
      "locales": {
        "en": "Send (Ctrl/Cmd+Enter to insert into the current run)",
        "zh": "发送（Ctrl/Cmd+Enter 插入当前执行）"
      }
    },
    "workspace": {
      "locales": {
        "en": "Workspace",
        "zh": "工作区"
      }
    },
    "conversationGroup": {
      "locales": {
        "en": "Conversation",
        "zh": "会话"
      }
    },
    "goalLoadFailed": {
      "locales": {
        "en": "Goal and message synchronization failed",
        "zh": "目标或消息同步失败"
      }
    },
    "goalRetry": {
      "locales": {
        "en": "Retry",
        "zh": "重试"
      }
    },
    "addAttachment": {
      "locales": {
        "en": "Attachment",
        "zh": "附件"
      }
    },
    "attachmentCountLimit": {
      "locales": {
        "en": "You can attach up to {{count}} files per message",
        "zh": "每条消息最多添加 {{count}} 个附件"
      },
      "insert": true
    },
    "thinking": {
      "locales": {
        "en": "Thinking",
        "zh": "深度思考"
      }
    },
    "newConversation": {
      "locales": {
        "en": "New conversation",
        "zh": "新对话"
      }
    },
    "newConversationFailed": {
      "locales": {
        "en": "Failed to start a new conversation, please retry",
        "zh": "创建新对话失败，请重试"
      }
    },
    "stopRequesting": {
      "locales": {
        "en": "Requesting stop",
        "zh": "正在提交停止请求"
      }
    },
    "stopSubmitted": {
      "locales": {
        "en": "Stop requested; awaiting completion",
        "zh": "停止已提交，等待执行结束"
      }
    },
    "stopGeneration": {
      "locales": {
        "en": "Stop generation",
        "zh": "停止生成"
      }
    },
    "fileUploadError": {
      "locales": {
        "en": "File upload failed, please try again",
        "zh": "文件上传失败，请重试"
      }
    },
    "attachmentFileNameTooLong": {
      "locales": {
        "en": "Filename exceeds 255 UTF-8 bytes; rename it and try again",
        "zh": "文件名超过 255 个 UTF-8 字节，请重命名后重试"
      }
    },
    "pastedImageFileNameShortened": {
      "locales": {
        "en": "Pasted image filename shortened",
        "zh": "已缩短粘贴图片的文件名"
      }
    },
    "moreAttachments": {
      "locales": {
        "en": "... +{{count}}",
        "zh": "... +{{count}} 个"
      },
      "insert": true
    },
    "allAttachments": {
      "locales": {
        "en": "All files ({{count}})",
        "zh": "全部文件（{{count}}）"
      },
      "insert": true
    },
    "viewAllAttachments": {
      "locales": {
        "en": "View all {{count}} files",
        "zh": "查看全部 {{count}} 个文件"
      },
      "insert": true
    },
    "noSuggestionItems": {
      "locales": {
        "en": "No capabilities available",
        "zh": "暂无可用能力"
      }
    },
    "noSuggestionResults": {
      "locales": {
        "en": "No matching capabilities",
        "zh": "没有匹配的能力"
      }
    },
    "suggestionListLabel": {
      "locales": {
        "en": "Capability suggestions",
        "zh": "能力建议"
      }
    },
    "referenceGroup": {
      "locales": {
        "en": "Referenced conversations",
        "zh": "引用会话"
      }
    },
    "removeReference": {
      "locales": {
        "en": "Remove reference",
        "zh": "移除引用"
      }
    },
    "contextGroup": {
      "locales": {
        "en": "Context",
        "zh": "上下文"
      }
    },
    "compactContext": {
      "locales": {
        "en": "Compact context",
        "zh": "压缩上下文"
      }
    },
    "contextUsageLoading": {
      "locales": {
        "en": "Loading",
        "zh": "读取中"
      }
    },
    "contextUnavailable": {
      "locales": {
        "en": "--",
        "zh": "--"
      }
    },
    "noContext": {
      "locales": {
        "en": "No context yet",
        "zh": "暂无上下文"
      }
    },
    "waitForGeneration": {
      "locales": {
        "en": "Available after generation",
        "zh": "生成结束后可压缩"
      }
    },
    "compactContextTitle": {
      "locales": {
        "en": "Compact conversation context?",
        "zh": "压缩当前会话上下文？"
      }
    },
    "compactContextDescription": {
      "locales": {
        "en": "Current usage is {{percentage}}. Earlier context will be summarized and some details may be omitted",
        "zh": "当前上下文使用率为 {{percentage}}，较早内容将被归纳为摘要，部分细节可能会遗漏"
      },
      "insert": true
    },
    "compactContextCancel": {
      "locales": {
        "en": "Cancel",
        "zh": "取消"
      }
    },
    "compactContextConfirm": {
      "locales": {
        "en": "Compact",
        "zh": "确认压缩"
      }
    },
    "compactingContext": {
      "locales": {
        "en": "Compacting",
        "zh": "正在压缩"
      }
    },
    "compactContextSucceeded": {
      "locales": {
        "en": "Context compacted",
        "zh": "上下文已压缩"
      }
    },
    "compactContextFailed": {
      "locales": {
        "en": "Failed to compact context",
        "zh": "上下文压缩失败，请重试"
      }
    },
    "voiceInput": {
      "locales": {
        "en": "Voice input",
        "zh": "语音输入"
      }
    },
    "voiceHoldToTalk": {
      "locales": {
        "en": "Hold to talk",
        "zh": "按住说话"
      }
    },
    "voiceReleaseToSend": {
      "locales": {
        "en": "Release to transcribe",
        "zh": "松手转文字"
      }
    },
    "voiceRecording": {
      "locales": {
        "en": "Recording",
        "zh": "正在录音"
      }
    },
    "voiceTranscribing": {
      "locales": {
        "en": "Transcribing",
        "zh": "正在转写"
      }
    },
    "voiceSwitchToKeyboard": {
      "locales": {
        "en": "Switch to keyboard",
        "zh": "切换到键盘"
      }
    },
    "voicePermissionDenied": {
      "locales": {
        "en": "Microphone permission denied",
        "zh": "未授予麦克风权限"
      }
    },
    "voiceTooShort": {
      "locales": {
        "en": "Recording too short",
        "zh": "录音太短，请重试"
      }
    },
    "voiceFailed": {
      "locales": {
        "en": "Speech transcription failed, please retry",
        "zh": "语音识别失败，请重试"
      }
    },
    "voiceUnsupported": {
      "locales": {
        "en": "Recording is not supported in this browser",
        "zh": "当前浏览器不支持录音"
      }
    },
    "imageEditLimitReached": {
      "locales": {
        "en": "Up to {{count}} reference image(s) allowed per message",
        "zh": "当前模型单次最多挂载 {{count}} 张参考图"
      },
      "insert": true
    },
    "imageEditRegion": {
      "locales": {
        "en": "Select edit region",
        "zh": "选区重绘"
      }
    }
  },
  "agents-chat-message": {
    "parentTurn": {
      "locales": {
        "en": "Parent task",
        "zh": "父级任务"
      }
    },
    "parentSteer": {
      "locales": {
        "en": "Parent interjection",
        "zh": "父级插话"
      }
    },
    "copied": {
      "locales": {
        "en": "Copied to clipboard",
        "zh": "已复制到剪贴板"
      }
    },
    "copyFailed": {
      "locales": {
        "en": "Copy failed",
        "zh": "复制失败"
      }
    },
    "copyReply": {
      "locales": {
        "en": "Copy reply",
        "zh": "复制回复"
      }
    },
    "copyUserMessage": {
      "locales": {
        "en": "Copy message",
        "zh": "复制消息"
      }
    },
    "scrollToBottom": {
      "locales": {
        "en": "Scroll to bottom",
        "zh": "回到底部"
      }
    },
    "loadingOlderMessages": {
      "locales": {
        "en": "Loading earlier messages...",
        "zh": "正在加载更早的消息..."
      }
    },
    "expandUserMessage": {
      "locales": {
        "en": "Expand",
        "zh": "展开"
      }
    },
    "collapseUserMessage": {
      "locales": {
        "en": "Collapse",
        "zh": "收起"
      }
    },
    "compressContext": {
      "locales": {
        "en": "Compress context",
        "zh": "压缩上下文"
      }
    },
    "compressingContext": {
      "locales": {
        "en": "Compressing context...",
        "zh": "上下文压缩中..."
      }
    },
    "messageLoading": {
      "locales": {
        "en": "Loading content...",
        "zh": "内容加载中..."
      }
    },
    "hiddenToolsRunning": {
      "locales": {
        "en": "Running {{count}} tools",
        "zh": "正在执行 {{count}} 个工具"
      },
      "insert": true
    },
    "hiddenToolsCompleted": {
      "locales": {
        "en": "Executed {{count}} tools",
        "zh": "已执行 {{count}} 个工具"
      },
      "insert": true
    },
    "additionalToolsRunning": {
      "locales": {
        "en": "Running {{count}} more tools",
        "zh": "另有 {{count}} 个工具正在执行"
      },
      "insert": true
    },
    "additionalToolsCompleted": {
      "locales": {
        "en": "Executed {{count}} more tools",
        "zh": "另执行 {{count}} 个工具"
      },
      "insert": true
    },
    "hiddenToolsMore": {
      "locales": {
        "en": "{{count}} more tools",
        "zh": "另外 {{count}} 个工具"
      },
      "insert": true
    },
    "chatClientRequest": {
      "locales": {
        "en": "Sent {{count}} messages to the model",
        "zh": "已向模型发送 {{count}} 条消息"
      },
      "insert": true
    },
    "chatClientResponse": {
      "locales": {
        "en": "Received {{count}} model messages",
        "zh": "已收到模型返回的 {{count}} 条消息"
      },
      "insert": true
    },
    "interrupted": {
      "locales": {
        "en": "Interrupted",
        "zh": "已中断"
      }
    },
    "interruptedDescription": {
      "locales": {
        "en": "Generation stopped",
        "zh": "生成已停止"
      }
    },
    "queued": {
      "locales": {
        "en": "Queued",
        "zh": "排队中"
      }
    },
    "cancelQueued": {
      "locales": {
        "en": "Cancel",
        "zh": "取消排队"
      }
    },
    "steerQueued": {
      "locales": {
        "en": "Insert into current run",
        "zh": "插入当前执行"
      }
    },
    "steerFailed": {
      "locales": {
        "en": "Failed to insert the queued message",
        "zh": "插入当前执行失败"
      }
    },
    "steerNotSteerable": {
      "locales": {
        "en": "The message already started or changed state",
        "zh": "消息已开始执行或状态已变化"
      }
    },
    "notRunning": {
      "locales": {
        "en": "No run is active, the message stays queued",
        "zh": "当前没有正在执行的回合，已保留排队"
      }
    },
    "steerAwaitingUserAction": {
      "locales": {
        "en": "The assistant is waiting for your response, so this message cannot be inserted right now",
        "zh": "智能体正在等待你的回答或审批，暂不能插入当前执行"
      }
    },
    "cancelled": {
      "locales": {
        "en": "Cancelled before execution",
        "zh": "已在执行前取消"
      }
    },
    "cancelQueuedFailed": {
      "locales": {
        "en": "Failed to cancel queued message",
        "zh": "取消排队消息失败"
      }
    },
    "artifactsTitle": {
      "locales": {
        "en": "Artifacts",
        "zh": "产出制品"
      }
    },
    "artifactsSubtitle": {
      "locales": {
        "en": "Generated by agent",
        "zh": "由智能体生成"
      }
    },
    "artifactsCount": {
      "locales": {
        "en": "{{count}} items",
        "zh": "{{count}} 个"
      },
      "insert": true
    },
    "artifactFullscreen": {
      "locales": {
        "en": "Fullscreen",
        "zh": "全屏查看"
      }
    },
    "artifactDownload": {
      "locales": {
        "en": "Download",
        "zh": "下载"
      }
    },
    "artifactDownloadFailed": {
      "locales": {
        "en": "Download failed",
        "zh": "下载失败"
      }
    },
    "artifactPreviewHint": {
      "locales": {
        "en": "Click to preview",
        "zh": "点击预览"
      }
    },
    "artifactEditImage": {
      "locales": {
        "en": "Edit region",
        "zh": "局部修改"
      }
    },
    "artifactReferenceEdit": {
      "locales": {
        "en": "Use as reference",
        "zh": "引用为参考图"
      }
    },
    "artifactHtmlPage": {
      "locales": {
        "en": "Web page",
        "zh": "网页"
      }
    },
    "compactorWarningDegradeTitle": {
      "locales": {
        "en": "Context compacted",
        "zh": "上下文已压缩"
      }
    },
    "compactorWarningLockedTitle": {
      "locales": {
        "en": "Auto-compact paused",
        "zh": "自动压缩已暂停"
      }
    },
    "sanitizedCitationsAudit": {
      "locales": {
        "en": "Automatically filtered {{count}} unverified citation(s)",
        "zh": "已自动过滤 {{count}} 处未通过证据白名单的引用"
      },
      "insert": true
    },
    "elementAnnotationsCount": {
      "locales": {
        "en": "{{count}} Annotations",
        "zh": "{{count}} 条批注"
      },
      "insert": true
    },
    "elementAnnotationCallsite": {
      "locales": {
        "en": "Callsite",
        "zh": "调用点"
      }
    },
    "elementAnnotationDefinition": {
      "locales": {
        "en": "Definition",
        "zh": "底层定义"
      }
    },
    "elementAnnotationAnchorOnly": {
      "locales": {
        "en": "Element anchor (details in message)",
        "zh": "仅锚定元素（由正文统一说明）"
      }
    },
    "elementAnnotationInstanceOf": {
      "locales": {
        "en": "Item {{index}}/{{total}}",
        "zh": "第 {{index}}/{{total}} 项"
      },
      "insert": true
    },
    "elementAnnotationsDialogTitle": {
      "locales": {
        "en": "Element Annotations ({{count}})",
        "zh": "页面元素批注（{{count}} 条）"
      },
      "insert": true
    },
    "elementAnnotationsDialogDesc": {
      "locales": {
        "en": "Inspect the selected page elements and modification notes attached to this message.",
        "zh": "查看本条消息关联的页面元素定位与修改说明。"
      }
    },
    "elementAnnotationsClose": {
      "locales": {
        "en": "Close",
        "zh": "关闭"
      }
    }
  },
  "agents-chat-queue": {
    "title": {
      "locales": {
        "en": "Queued messages ({{count}})",
        "zh": "排队消息（{{count}}）"
      },
      "insert": true
    },
    "attachmentOnly": {
      "locales": {
        "en": "Message with {{count}} attachments",
        "zh": "包含 {{count}} 个附件的消息"
      },
      "insert": true
    },
    "annotationOnly": {
      "locales": {
        "en": "{{count}} annotations",
        "zh": "{{count}} 条批注"
      },
      "insert": true
    },
    "emptyMessage": {
      "locales": {
        "en": "Empty message",
        "zh": "空消息"
      }
    },
    "cancel": {
      "locales": {
        "en": "Cancel queued message",
        "zh": "取消排队消息"
      }
    },
    "cancelFailed": {
      "locales": {
        "en": "Failed to cancel queued message",
        "zh": "取消排队消息失败"
      }
    },
    "edit": {
      "locales": {
        "en": "Edit queued message",
        "zh": "编辑排队消息"
      }
    },
    "editFailed": {
      "locales": {
        "en": "Failed to edit queued message",
        "zh": "编辑排队消息失败"
      }
    },
    "steer": {
      "locales": {
        "en": "Insert into current run",
        "zh": "插入当前执行"
      }
    },
    "steerFailed": {
      "locales": {
        "en": "Failed to insert the queued message",
        "zh": "插入当前执行失败"
      }
    },
    "steerNotSteerable": {
      "locales": {
        "en": "The message already started or changed state",
        "zh": "消息已开始执行或状态已变化"
      }
    },
    "notRunning": {
      "locales": {
        "en": "No run is active, the message stays queued",
        "zh": "当前没有正在执行的回合，已保留排队"
      }
    },
    "steerAwaitingUserAction": {
      "locales": {
        "en": "The assistant is waiting for your response, so this message cannot be inserted right now",
        "zh": "智能体正在等待你的回答或审批，暂不能插入当前执行"
      }
    }
  },
  "agents-chat-subagents": {
    "title": {
      "locales": {
        "zh": "子智能体 · {{count}}",
        "en": "Subagents · {{count}}"
      },
      "insert": true
    },
    "unread": {
      "locales": {
        "zh": "有未读结果",
        "en": "Unread results"
      }
    },
    "open": {
      "locales": {
        "zh": "在工作区查看子智能体",
        "en": "View subagents in workspace"
      }
    }
  },
  "agents-conversation-replay": {
    "loadingHistory": {
      "locales": {
        "en": "Preparing conversation replay",
        "zh": "正在准备会话回放"
      }
    },
    "loadingMessages": {
      "locales": {
        "en": "Loaded {{loaded}} of {{total}} messages",
        "zh": "已加载 {{loaded}} / {{total}} 条消息"
      },
      "insert": true
    },
    "loadingEvents": {
      "locales": {
        "en": "Loaded execution steps for {{loaded}} of {{total}} messages",
        "zh": "已加载 {{loaded}} / {{total}} 条消息的执行步骤"
      },
      "insert": true
    },
    "loadFailed": {
      "locales": {
        "en": "Unable to load conversation replay",
        "zh": "会话回放加载失败"
      }
    },
    "loadFailedDescription": {
      "locales": {
        "en": "The shared history may still be preparing. Please try again",
        "zh": "分享历史可能仍在准备中，请稍后重试"
      }
    },
    "retry": {
      "locales": {
        "en": "Retry",
        "zh": "重试"
      }
    },
    "emptyTitle": {
      "locales": {
        "en": "No conversation history",
        "zh": "暂无会话历史"
      }
    },
    "emptyDescription": {
      "locales": {
        "en": "This shared conversation does not contain any replayable messages",
        "zh": "该分享会话中暂时没有可回放的消息"
      }
    }
  },
  "agents-conversation-replay-controls": {
    "play": {
      "locales": {
        "en": "Play",
        "zh": "播放"
      }
    },
    "pause": {
      "locales": {
        "en": "Pause",
        "zh": "暂停"
      }
    },
    "restart": {
      "locales": {
        "en": "Replay",
        "zh": "重新回放"
      }
    },
    "revealAll": {
      "locales": {
        "en": "Show all",
        "zh": "查看全部"
      }
    },
    "speed": {
      "locales": {
        "en": "Playback speed",
        "zh": "播放速度"
      }
    },
    "preparing": {
      "locales": {
        "en": "Preparing",
        "zh": "准备中"
      }
    },
    "playing": {
      "locales": {
        "en": "Playing",
        "zh": "回放中"
      }
    },
    "paused": {
      "locales": {
        "en": "Paused",
        "zh": "已暂停"
      }
    },
    "completed": {
      "locales": {
        "en": "Completed",
        "zh": "回放完成"
      }
    }
  },
  "ai-advisor": {
    "openAdvisorAria": {
      "locales": {
        "en": "Open {{title}} (Ctrl+Shift+K)",
        "zh": "打开{{title}}（Ctrl+Shift+K）"
      },
      "insert": true
    },
    "windowRegionAria": {
      "locales": {
        "en": "{{title}} panel",
        "zh": "{{title}}对话窗"
      },
      "insert": true
    },
    "processingBadge": {
      "locales": {
        "en": "Processing…",
        "zh": "处理中…"
      }
    },
    "processingShort": {
      "locales": {
        "en": "Running",
        "zh": "处理中"
      }
    },
    "newConversation": {
      "locales": {
        "en": "New conversation",
        "zh": "新建对话"
      }
    },
    "recentConversations": {
      "locales": {
        "en": "Recent conversations",
        "zh": "最近会话"
      }
    },
    "dockToRight": {
      "locales": {
        "en": "Dock to right",
        "zh": "停靠到右侧"
      }
    },
    "switchToFloating": {
      "locales": {
        "en": "Switch to floating window",
        "zh": "切换为自由悬浮窗"
      }
    },
    "minimizeWindow": {
      "locales": {
        "en": "Minimize",
        "zh": "收起"
      }
    },
    "minimizeWindowTooltip": {
      "locales": {
        "en": "Minimize (Esc)",
        "zh": "收起（Esc）"
      }
    },
    "resizeDockWidth": {
      "locales": {
        "en": "Drag to resize docked width",
        "zh": "拖拽调整停靠宽度"
      }
    },
    "dirtyGuardChip": {
      "locales": {
        "en": "Unsaved form · Navigation locked",
        "zh": "表单编辑中 · 已锁定跳转"
      }
    },
    "dirtyGuardTooltip": {
      "locales": {
        "en": "Unsaved forms: {{forms}} (automatic navigation paused)",
        "zh": "未保存表单：{{forms}}（自动跳转已保护）"
      },
      "insert": true
    },
    "pendingNavProtected": {
      "locales": {
        "en": "Unsaved form protected ({{forms}}) · AI suggests navigating to \"{{target}}\"",
        "zh": "已保护未保存表单（{{forms}}）· AI 建议前往「{{target}}」"
      },
      "insert": true
    },
    "pendingNavProceed": {
      "locales": {
        "en": "Navigate anyway",
        "zh": "仍要前往"
      }
    },
    "pendingNavStay": {
      "locales": {
        "en": "Stay on page",
        "zh": "留在此页"
      }
    },
    "undoBannerApplied": {
      "locales": {
        "en": "AI updated {{summary}}",
        "zh": "AI 已更新{{summary}}"
      },
      "insert": true
    },
    "undoBannerDefaultTarget": {
      "locales": {
        "en": "form fields",
        "zh": "表单内容"
      }
    },
    "undoAction": {
      "locales": {
        "en": "Undo",
        "zh": "撤销"
      }
    },
    "undoDismiss": {
      "locales": {
        "en": "Dismiss",
        "zh": "关闭"
      }
    },
    "undoCompleted": {
      "locales": {
        "en": "Reverted {{count}} field change(s).",
        "zh": "已撤销 {{count}} 项 AI 修改。"
      },
      "insert": true
    },
    "undoSkippedNotice": {
      "locales": {
        "en": "Kept your manual edits on: {{fields}}.",
        "zh": "已保留你手动修改的字段：{{fields}}。"
      },
      "insert": true
    },
    "undoUnrevertableNotice": {
      "locales": {
        "en": "Unable to restore drifted collection(s): {{fields}}.",
        "zh": "以下集合已发生结构变化，无法自动还原：{{fields}}。"
      },
      "insert": true
    },
    "undoNothingReverted": {
      "locales": {
        "en": "No AI changes were reverted because all affected fields were manually edited.",
        "zh": "受影响字段均已被手动修改，未覆盖任何内容。"
      }
    },
    "emptyDescription": {
      "locales": {
        "en": "Ask questions about current features, inspect diagnostics, or let the advisor help draft form updates.",
        "zh": "直接提问功能用法、查询当前配置状态，或让我协助填写表单草稿。"
      }
    },
    "inputPlaceholder": {
      "locales": {
        "en": "Ask anything or describe what you want to configure…",
        "zh": "输入问题或直接告诉我你想配置的内容…"
      }
    },
    "triggerExpand": {
      "locales": {
        "en": "AI Advisor",
        "zh": "AI 顾问"
      }
    },
    "triggerCollapse": {
      "locales": {
        "en": "Hide AI",
        "zh": "收起 AI"
      }
    }
  },
  "ai-chat-access": {
    "denied": {
      "locales": {
        "zh": "当前操作权限不足，请联系管理员",
        "en": "You do not have permission for this action. Contact an administrator"
      }
    }
  },
  "ai-conversation-archive-controls": {
    "archiveSuccess": {
      "locales": {
        "zh": "会话已归档",
        "en": "Conversation archived"
      }
    },
    "restoreSuccess": {
      "locales": {
        "zh": "会话已取消归档",
        "en": "Conversation unarchived"
      }
    },
    "loadMore": {
      "locales": {
        "zh": "展开其余 {{count}} 个会话",
        "en": "Show {{count}} remaining conversations"
      },
      "insert": true
    }
  },
  "ai-conversation-archive-menu-item": {
    "archive": {
      "locales": {
        "zh": "归档",
        "en": "Archive"
      }
    },
    "restore": {
      "locales": {
        "zh": "取消归档",
        "en": "Unarchive"
      }
    }
  },
  "ai-conversation-archive-notice": {
    "notice": {
      "locales": {
        "zh": "此会话已归档，仅可查看历史消息",
        "en": "This conversation is archived and its history is read-only"
      }
    },
    "restore": {
      "locales": {
        "zh": "取消归档",
        "en": "Unarchive"
      }
    }
  },
  "ai-conversation-archived-badge": {
    "archived": {
      "locales": {
        "zh": "已归档",
        "en": "Archived"
      }
    }
  },
  "ai-conversation-lifecycle": {
    "restoreSuccess": {
      "locales": {
        "zh": "会话已取消归档",
        "en": "Conversation unarchived"
      }
    }
  },
  "ai-conversation-lifecycle-unavailable": {
    "retry": {
      "locales": {
        "zh": "重试",
        "en": "Retry"
      }
    },
    "unavailable": {
      "locales": {
        "zh": "暂时无法确认会话状态，请刷新后重试",
        "en": "Conversation status is unavailable, please refresh and retry"
      }
    }
  },
  "ai-conversation-list": {
    "listTitle": {
      "locales": {
        "en": "Conversations",
        "zh": "会话列表"
      }
    },
    "newConversation": {
      "locales": {
        "en": "New Conversation",
        "zh": "新对话"
      }
    },
    "pendingConversation": {
      "locales": {
        "en": "New conversation",
        "zh": "新会话"
      }
    },
    "noConversations": {
      "locales": {
        "en": "No conversations yet",
        "zh": "暂无会话"
      }
    },
    "untitled": {
      "locales": {
        "en": "Untitled",
        "zh": "未命名对话"
      }
    },
    "deleteConversation": {
      "locales": {
        "en": "Delete",
        "zh": "删除"
      }
    },
    "deleteConfirmTitle": {
      "locales": {
        "en": "Delete Conversation",
        "zh": "删除会话"
      }
    },
    "deleteConfirmDesc": {
      "locales": {
        "en": "This action cannot be undone",
        "zh": "删除后不可恢复"
      }
    },
    "deleteSuccess": {
      "locales": {
        "en": "Conversation deleted",
        "zh": "会话已删除"
      }
    },
    "cancel": {
      "locales": {
        "en": "Cancel",
        "zh": "取消"
      }
    },
    "allGroups": {
      "locales": {
        "en": "All",
        "zh": "全部"
      }
    },
    "ungrouped": {
      "locales": {
        "en": "Ungrouped",
        "zh": "未分组"
      }
    },
    "newGroup": {
      "locales": {
        "en": "New group",
        "zh": "新建分组"
      }
    },
    "createGroup": {
      "locales": {
        "en": "Create group",
        "zh": "创建分组"
      }
    },
    "renameConversation": {
      "locales": {
        "en": "Rename",
        "zh": "重命名"
      }
    },
    "groupConversation": {
      "locales": {
        "en": "Group",
        "zh": "分组"
      }
    },
    "moreActions": {
      "locales": {
        "en": "More actions",
        "zh": "更多操作"
      }
    },
    "copyConversationId": {
      "locales": {
        "en": "Copy conversation ID",
        "zh": "复制会话 ID"
      }
    },
    "copyConversationIdSuccess": {
      "locales": {
        "en": "Conversation ID copied",
        "zh": "会话 ID 已复制"
      }
    },
    "copyConversationIdFailed": {
      "locales": {
        "en": "Copy failed. Select the text to copy manually",
        "zh": "复制失败，请手动选择复制"
      }
    },
    "executingConversation": {
      "locales": {
        "en": "{{title}}, running",
        "zh": "{{title}}，正在执行"
      },
      "insert": true
    },
    "confirmationRequiredConversation": {
      "locales": {
        "en": "{{title}}, waiting for user confirmation",
        "zh": "{{title}}，等待用户确认"
      },
      "insert": true
    },
    "confirmationRequired": {
      "locales": {
        "en": "Waiting for confirmation",
        "zh": "等待用户确认"
      }
    },
    "unreadConversation": {
      "locales": {
        "en": "{{title}}, unread result",
        "zh": "{{title}}，有未读结果"
      },
      "insert": true
    },
    "pinConversation": {
      "locales": {
        "en": "Pin",
        "zh": "置顶"
      }
    },
    "unpinConversation": {
      "locales": {
        "en": "Unpin",
        "zh": "取消置顶"
      }
    },
    "moveToGroup": {
      "locales": {
        "en": "Move to group",
        "zh": "移动到分组"
      }
    },
    "loadMore": {
      "locales": {
        "en": "Load more",
        "zh": "加载更多"
      }
    },
    "groupsLoadFailed": {
      "locales": {
        "en": "Could not load folders",
        "zh": "分组加载失败"
      }
    },
    "retryLoadGroups": {
      "locales": {
        "en": "Retry",
        "zh": "重试"
      }
    },
    "renameGroup": {
      "locales": {
        "en": "Rename group",
        "zh": "重命名分组"
      }
    },
    "deleteGroup": {
      "locales": {
        "en": "Delete group",
        "zh": "删除分组"
      }
    },
    "deleteGroupConfirm": {
      "locales": {
        "en": "Conversations in this group will move to ungrouped.",
        "zh": "删除分组后，其中的会话将移回未分组。"
      }
    },
    "nameDialogDescription": {
      "locales": {
        "en": "Enter a name to continue",
        "zh": "输入名称后继续"
      }
    },
    "nameLabel": {
      "locales": {
        "en": "Name",
        "zh": "名称"
      }
    },
    "save": {
      "locales": {
        "en": "Save",
        "zh": "保存"
      }
    },
    "saving": {
      "locales": {
        "en": "Saving",
        "zh": "保存中"
      }
    },
    "saved": {
      "locales": {
        "en": "Saved",
        "zh": "已保存"
      }
    },
    "expandFolder": {
      "locales": {
        "en": "Expand folder",
        "zh": "展开文件夹"
      }
    },
    "collapseFolder": {
      "locales": {
        "en": "Collapse folder",
        "zh": "折叠文件夹"
      }
    },
    "dragConversation": {
      "locales": {
        "en": "Draggable conversation",
        "zh": "可拖动会话"
      }
    }
  },
  "ai-conversation-status-filter": {
    "view": {
      "locales": {
        "zh": "会话状态",
        "en": "Conversation status"
      }
    },
    "active": {
      "locales": {
        "zh": "正常",
        "en": "Active"
      }
    },
    "all": {
      "locales": {
        "zh": "正常+归档",
        "en": "Active + archived"
      }
    },
    "archivedOnly": {
      "locales": {
        "zh": "仅归档",
        "en": "Archived only"
      }
    }
  },
  "ai-generated-label": {
    "notice": {
      "locales": {
        "zh": "内容由 AI 生成，请仔细甄别",
        "en": "AI-generated content — verify before relying on it"
      }
    }
  },
  "ask": {
    "singleChoice": {
      "locales": {
        "en": "Single choice",
        "zh": "单选"
      }
    },
    "multipleChoice": {
      "locales": {
        "en": "Multiple choice",
        "zh": "多选"
      }
    },
    "timeout": {
      "locales": {
        "en": "Timeout",
        "zh": "已超时"
      }
    },
    "submit": {
      "locales": {
        "en": "Submit",
        "zh": "提交"
      }
    },
    "confirmAnswer": {
      "locales": {
        "en": "Confirm answers",
        "zh": "确认回答"
      }
    },
    "nextQuestion": {
      "locales": {
        "en": "Next",
        "zh": "下一题"
      }
    },
    "previousQuestion": {
      "locales": {
        "en": "Previous",
        "zh": "上一题"
      }
    },
    "submitting": {
      "locales": {
        "en": "Submitting",
        "zh": "提交中"
      }
    },
    "recommended": {
      "locales": {
        "en": "Recommended",
        "zh": "推荐"
      }
    },
    "resetToRecommended": {
      "locales": {
        "en": "Reset to recommended",
        "zh": "恢复推荐选项"
      }
    },
    "questionTab": {
      "locales": {
        "en": "Q{{index}}",
        "zh": "问题{{index}}"
      },
      "insert": true
    },
    "selectionRequired": {
      "locales": {
        "en": "Select an option",
        "zh": "请选择一项"
      }
    },
    "multiSelectionRequired": {
      "locales": {
        "en": "Select at least one option",
        "zh": "请至少选择一项"
      }
    },
    "customInputRequired": {
      "locales": {
        "en": "Enter your custom answer",
        "zh": "请输入自定义回答"
      }
    },
    "customExclusiveHint": {
      "locales": {
        "en": "A custom answer replaces the preset options for this question",
        "zh": "自定义回答与预设选项互斥，本题将只提交自定义内容"
      }
    },
    "customInputOption": {
      "locales": {
        "en": "Other (custom answer)",
        "zh": "其他（自定义回答）"
      }
    },
    "copyOption": {
      "locales": {
        "en": "Copy option",
        "zh": "复制选项"
      }
    },
    "copied": {
      "locales": {
        "en": "Copied to clipboard",
        "zh": "已复制到剪贴板"
      }
    },
    "copyFailed": {
      "locales": {
        "en": "Copy failed",
        "zh": "复制失败"
      }
    },
    "customInputPlaceholder": {
      "locales": {
        "en": "Type your own answer...",
        "zh": "输入自定义回答..."
      }
    }
  },
  "attachments": {
    "source": {
      "locales": {
        "en": "Source",
        "zh": "来源"
      }
    },
    "image": {
      "locales": {
        "en": "Image",
        "zh": "图片"
      }
    },
    "attachment": {
      "locales": {
        "en": "Attachment",
        "zh": "附件"
      }
    },
    "remove": {
      "locales": {
        "en": "Remove",
        "zh": "移除"
      }
    },
    "noAttachments": {
      "locales": {
        "en": "No attachments",
        "zh": "无附件"
      }
    }
  },
  "carousel": {
    "previousSlide": {
      "locales": {
        "en": "Previous slide",
        "zh": "上一张"
      }
    },
    "nextSlide": {
      "locales": {
        "en": "Next slide",
        "zh": "下一张"
      }
    }
  },
  "chat-stream-status-panel": {
    "offlineTitle": {
      "locales": {
        "en": "Network connection lost",
        "zh": "网络连接已断开"
      }
    },
    "offlineDescription": {
      "locales": {
        "en": "The system will keep trying after this device is back online. Replies already shown will not be lost. Please do not refresh the page",
        "zh": "设备恢复联网后，系统会自动继续尝试。当前已经显示的回复不会丢失，请不要刷新页面"
      }
    },
    "offlineBadge": {
      "locales": {
        "en": "Waiting for network",
        "zh": "等待联网"
      }
    },
    "reconnectingTitle": {
      "locales": {
        "en": "The AI reply has paused. Reconnecting automatically…",
        "zh": "AI 回复暂时没有继续，正在自动恢复…"
      }
    },
    "reconnectingDescription": {
      "locales": {
        "en": "No new reply content has arrived for a while, so the system is reconnecting automatically. Content already shown will not be lost. Please do not refresh the page",
        "zh": "系统暂时没有收到新的回复内容，正在自动重新连接。已显示内容不会丢失，请不要刷新页面"
      }
    },
    "reconnectingBufferedTitle": {
      "locales": {
        "en": "The AI reply is not displaying normally. Recovering automatically…",
        "zh": "AI 回复显示异常，正在自动恢复…"
      }
    },
    "reconnectingBufferedDescription": {
      "locales": {
        "en": "The reply may not be appearing promptly and could show all at once after a pause. The system is retrying the current connection",
        "zh": "系统检测到回复内容可能没有及时显示，可能会在等待一段时间后一次性出现。系统正在重试当前连接"
      }
    },
    "reconnectingUnavailableTitle": {
      "locales": {
        "en": "This network cannot receive AI replies reliably. Retrying…",
        "zh": "当前网络无法稳定接收 AI 回复，正在重试…"
      }
    },
    "reconnectingUnavailableDescription": {
      "locales": {
        "en": "New reply content has repeatedly failed to arrive in time. Check your network, proxy, or security software. The system will continue trying automatically",
        "zh": "系统多次没有及时收到新的回复内容。请检查网络、代理或安全软件设置，系统仍会继续自动尝试"
      }
    },
    "recoveringBadge": {
      "locales": {
        "en": "Recovering",
        "zh": "自动恢复中"
      }
    },
    "rebuildingTitle": {
      "locales": {
        "en": "Connection restored. Synchronizing the reply…",
        "zh": "连接已恢复，正在同步回复内容…"
      }
    },
    "rebuildingDescription": {
      "locales": {
        "en": "The system is restoring reply content that was not shown. Content already displayed may adjust briefly. Please wait",
        "zh": "系统正在补回刚才未显示的回复内容，已显示的内容可能会短暂调整，请稍候"
      }
    },
    "rebuildingBufferedDescription": {
      "locales": {
        "en": "The system is restoring the reply, but this network may still delay its display. You can check the connection again after synchronization finishes",
        "zh": "系统正在补回回复内容，但当前网络仍可能导致内容延迟显示。同步完成后可以重新检测网络"
      }
    },
    "syncingBadge": {
      "locales": {
        "en": "Synchronizing",
        "zh": "同步中"
      }
    },
    "checkingTitle": {
      "locales": {
        "en": "Checking the AI reply connection…",
        "zh": "正在检查 AI 回复连接…"
      }
    },
    "checkingDescription": {
      "locales": {
        "en": "The system is testing whether AI replies can display continuously. This does not send your conversation content and usually takes about 3 seconds",
        "zh": "系统正在测试 AI 回复能否持续显示。检测不会发送你的对话内容，通常约 3 秒完成"
      }
    },
    "checkingBadge": {
      "locales": {
        "en": "Checking",
        "zh": "检测中"
      }
    },
    "suspectedTitle": {
      "locales": {
        "en": "The AI reply may be delayed",
        "zh": "AI 回复显示可能有延迟"
      }
    },
    "suspectedDescription": {
      "locales": {
        "en": "The system noticed an unusual delay in reply delivery and is checking the connection. Content already shown will not be lost",
        "zh": "系统发现回复内容到达速度异常，正在检查连接质量。当前已经显示的内容不会丢失"
      }
    },
    "suspectedBadge": {
      "locales": {
        "en": "Checking",
        "zh": "检查中"
      }
    },
    "bufferedTitle": {
      "locales": {
        "en": "The AI reply may appear late",
        "zh": "AI 回复可能会延迟显示"
      }
    },
    "bufferedDescription": {
      "locales": {
        "en": "The reply may pause and then appear all at once. Try another network or turn off your proxy or accelerator, then check again",
        "zh": "系统检测到回复内容可能会停顿一段时间后一次性出现。你可以切换网络、关闭代理或加速器后重新检测"
      }
    },
    "bufferedSwitchDescription": {
      "locales": {
        "en": "This network is buffering SSE replies. Switch to WebSocket to continue receiving the current reply in real time",
        "zh": "当前网络正在缓存 SSE 回复，可切换到 WebSocket 实时续接当前回复"
      }
    },
    "bufferedBadge": {
      "locales": {
        "en": "Display delayed",
        "zh": "显示延迟"
      }
    },
    "switchToWebSocket": {
      "locales": {
        "en": "Switch to WebSocket",
        "zh": "切换到 WebSocket"
      }
    },
    "continueSse": {
      "locales": {
        "en": "Continue with SSE",
        "zh": "继续使用 SSE"
      }
    },
    "unavailableTitle": {
      "locales": {
        "en": "This network cannot receive AI replies reliably",
        "zh": "当前网络无法稳定接收 AI 回复"
      }
    },
    "unavailableDescription": {
      "locales": {
        "en": "Reply content did not arrive in time. Check your network, proxy, or security software, then run the check again",
        "zh": "系统未能及时收到回复内容。请检查网络、代理或安全软件设置，然后重新检测"
      }
    },
    "unavailableBadge": {
      "locales": {
        "en": "Connection issue",
        "zh": "连接异常"
      }
    },
    "inconclusiveTitle": {
      "locales": {
        "en": "The reply connection could not be confirmed",
        "zh": "暂时无法判断回复连接是否正常"
      }
    },
    "inconclusiveDescription": {
      "locales": {
        "en": "The page may have moved to the background during the check, or the device may have briefly gone offline. Keep the page open, confirm the device is online, and check again",
        "zh": "检测时页面可能切到了后台，或者设备曾短暂离线。请保持页面打开并确认设备已联网，然后重新检测"
      }
    },
    "inconclusiveBadge": {
      "locales": {
        "en": "Not confirmed",
        "zh": "无法确认"
      }
    },
    "retry": {
      "locales": {
        "en": "Check again",
        "zh": "重新检测"
      }
    },
    "checking": {
      "locales": {
        "en": "Checking",
        "zh": "检测中"
      }
    }
  },
  "code-preview": {
    "jsonTooLargeTitle": {
      "locales": {
        "zh": "JSON 文件内容过长",
        "en": "JSON file is too large"
      }
    },
    "jsonTooLargeDescription": {
      "locales": {
        "zh": "内容长度超过 100 KB，请下载后查看",
        "en": "The content exceeds 100 KB. Download the file to view it"
      }
    },
    "download": {
      "locales": {
        "zh": "下载文件",
        "en": "Download file"
      }
    }
  },
  "command": {
    "title": {
      "locales": {
        "en": "Command Palette",
        "zh": "命令面板"
      }
    },
    "description": {
      "locales": {
        "en": "Search for a command to run...",
        "zh": "搜索要运行的命令..."
      }
    }
  },
  "conversation": {
    "noMessages": {
      "locales": {
        "en": "No messages yet",
        "zh": "暂无消息"
      }
    },
    "startConversation": {
      "locales": {
        "en": "Start a conversation to see messages here",
        "zh": "开始对话以查看消息"
      }
    }
  },
  "conversation-schedule-edit-dialog": {
    "title": {
      "locales": {
        "zh": "编辑定时调度",
        "en": "Edit scheduled task"
      }
    },
    "description": {
      "locales": {
        "zh": "修改只影响后续触发，类型不可切换",
        "en": "Changes affect future runs only; the schedule type cannot change"
      }
    },
    "titleLabel": {
      "locales": {
        "zh": "标题",
        "en": "Title"
      }
    },
    "promptLabel": {
      "locales": {
        "zh": "提醒正文",
        "en": "Instruction"
      }
    },
    "timeLabel": {
      "locales": {
        "zh": "触发时间",
        "en": "Run at"
      }
    },
    "frequencyLabel": {
      "locales": {
        "zh": "频率",
        "en": "Frequency"
      }
    },
    "runTimeLabel": {
      "locales": {
        "zh": "执行时间",
        "en": "Run time"
      }
    },
    "weekdayLabel": {
      "locales": {
        "zh": "星期（可多选）",
        "en": "Weekdays"
      }
    },
    "monthDayLabel": {
      "locales": {
        "zh": "日期（1–28）",
        "en": "Days (1–28)"
      }
    },
    "cronLabel": {
      "locales": {
        "zh": "Cron 表达式",
        "en": "Cron expression"
      }
    },
    "timeZoneHelp": {
      "locales": {
        "zh": "按日程创建时的时区解释：{{zone}}",
        "en": "Interpreted in the schedule's time zone: {{zone}}"
      },
      "insert": true
    },
    "cronHelp": {
      "locales": {
        "zh": "周期表达式生效于时区 {{zone}}，相邻触发间隔不少于 1 分钟",
        "en": "Runs in {{zone}}; consecutive runs must be at least one minute apart"
      },
      "insert": true
    },
    "cancel": {
      "locales": {
        "zh": "取消",
        "en": "Cancel"
      }
    },
    "save": {
      "locales": {
        "zh": "保存",
        "en": "Save"
      }
    },
    "saving": {
      "locales": {
        "zh": "保存中",
        "en": "Saving"
      }
    }
  },
  "cron-expression-editor": {
    "segmentedMode": {
      "locales": {
        "zh": "分段编辑",
        "en": "Field editor"
      }
    },
    "rawMode": {
      "locales": {
        "zh": "原文输入",
        "en": "Raw expression"
      }
    },
    "segmentedHelp": {
      "locales": {
        "zh": "每个输入框对应一个 Cron 字段，支持单值、列表、范围、步长以及 L/W/# 等语法",
        "en": "Each input edits one Cron field. Values, lists, ranges, steps, and L/W/# syntax are supported"
      }
    },
    "syntaxHelpLabel": {
      "locales": {
        "zh": "查看 Cron 语法说明",
        "en": "View Cron syntax help"
      }
    },
    "syntaxHelpTitle": {
      "locales": {
        "zh": "Cron 字段与符号说明",
        "en": "Cron fields and symbols"
      }
    },
    "fieldOptionsTitle": {
      "locales": {
        "zh": "字段可选值",
        "en": "Allowed field values"
      }
    },
    "timeFields": {
      "locales": {
        "zh": "时间字段",
        "en": "Time fields"
      }
    },
    "calendarFields": {
      "locales": {
        "zh": "日历字段",
        "en": "Calendar fields"
      }
    },
    "second": {
      "locales": {
        "zh": "秒",
        "en": "Second"
      }
    },
    "secondHint": {
      "locales": {
        "zh": "0–59",
        "en": "0–59"
      }
    },
    "minute": {
      "locales": {
        "zh": "分",
        "en": "Minute"
      }
    },
    "minuteHint": {
      "locales": {
        "zh": "0–59",
        "en": "0–59"
      }
    },
    "hour": {
      "locales": {
        "zh": "时",
        "en": "Hour"
      }
    },
    "hourHint": {
      "locales": {
        "zh": "0–23",
        "en": "0–23"
      }
    },
    "dayOfMonth": {
      "locales": {
        "zh": "日",
        "en": "Day"
      }
    },
    "dayOfMonthHint": {
      "locales": {
        "zh": "日期或 L/W/?",
        "en": "Date or L/W/?"
      }
    },
    "month": {
      "locales": {
        "zh": "月",
        "en": "Month"
      }
    },
    "monthHint": {
      "locales": {
        "zh": "数字或英文别名",
        "en": "Number or alias"
      }
    },
    "dayOfWeek": {
      "locales": {
        "zh": "星期",
        "en": "Weekday"
      }
    },
    "dayOfWeekHint": {
      "locales": {
        "zh": "数字、别名或 L/#/?",
        "en": "Number, alias, or L/#/?"
      }
    },
    "year": {
      "locales": {
        "zh": "年（可选）",
        "en": "Year (optional)"
      }
    },
    "yearHint": {
      "locales": {
        "zh": "留空或 1970–2499",
        "en": "Blank or 1970–2499"
      }
    },
    "multipleValuesHint": {
      "locales": {
        "zh": "多值用英文逗号分隔",
        "en": "Separate multiple values with commas"
      }
    },
    "secondOptions": {
      "locales": {
        "zh": "0–59；多个值用英文逗号分隔，支持 *、范围和步长",
        "en": "0–59; separate multiple values with commas; supports *, ranges, and steps"
      }
    },
    "minuteOptions": {
      "locales": {
        "zh": "0–59；多个值用英文逗号分隔，支持 *、范围和步长",
        "en": "0–59; separate multiple values with commas; supports *, ranges, and steps"
      }
    },
    "hourOptions": {
      "locales": {
        "zh": "0–23；多个值用英文逗号分隔，支持 *、范围和步长",
        "en": "0–23; separate multiple values with commas; supports *, ranges, and steps"
      }
    },
    "dayOfMonthOptions": {
      "locales": {
        "zh": "1–31；多个值用英文逗号分隔，支持 *、?、L、W、范围和步长",
        "en": "1–31; separate multiple values with commas; supports *, ?, L, W, ranges, and steps"
      }
    },
    "monthOptions": {
      "locales": {
        "zh": "1–12 或 JAN–DEC；多个值用英文逗号分隔，支持 *、范围和步长",
        "en": "1–12 or JAN–DEC; separate multiple values with commas; supports *, ranges, and steps"
      }
    },
    "dayOfWeekOptions": {
      "locales": {
        "zh": "1–7 或 SUN–SAT；多个值用英文逗号分隔，支持 *、?、L、#、范围和步长",
        "en": "1–7 or SUN–SAT; separate multiple values with commas; supports *, ?, L, #, ranges, and steps"
      }
    },
    "yearOptions": {
      "locales": {
        "zh": "可留空；填写时为 1970–2499，多个值用英文逗号分隔，也支持范围和步长",
        "en": "Optional; when present, use 1970–2499, separate multiple values with commas, and use ranges or steps"
      }
    },
    "symbolsTitle": {
      "locales": {
        "zh": "符号含义",
        "en": "Symbol meanings"
      }
    },
    "anySymbol": {
      "locales": {
        "zh": "任意值，例如分钟字段的 * 表示每分钟",
        "en": "Any value. For example, * in the minute field means every minute"
      }
    },
    "unspecifiedSymbol": {
      "locales": {
        "zh": "不指定具体值，仅用于“日”或“星期”字段",
        "en": "No specific value; only valid in the day-of-month or weekday field"
      }
    },
    "listSymbol": {
      "locales": {
        "zh": "分隔多个值，例如 0,15,30",
        "en": "Separates multiple values, such as 0,15,30"
      }
    },
    "rangeSymbol": {
      "locales": {
        "zh": "连续范围，例如 MON-FRI",
        "en": "A continuous range, such as MON-FRI"
      }
    },
    "stepSymbol": {
      "locales": {
        "zh": "按间隔执行，例如 */15 表示每 15 个单位",
        "en": "A step interval; */15 means every 15 units"
      }
    },
    "lastSymbol": {
      "locales": {
        "zh": "最后一天；与星期组合时可表示当月最后一个指定星期",
        "en": "The last day; with a weekday it can mean the last matching weekday of the month"
      }
    },
    "weekdaySymbol": {
      "locales": {
        "zh": "距离指定日期最近的工作日，仅用于“日”，例如 15W",
        "en": "The nearest weekday to a date; only valid for day-of-month, such as 15W"
      }
    },
    "ordinalSymbol": {
      "locales": {
        "zh": "当月第几个星期，仅用于“星期”，例如 MON#2",
        "en": "The nth weekday of the month; only valid for weekday, such as MON#2"
      }
    },
    "syntaxHelpNote": {
      "locales": {
        "zh": "星期建议使用 SUN–SAT，避免不同 Cron 方言对数字星期的定义差异；保存前可用“解析未来时间”确认结果",
        "en": "Prefer SUN–SAT for weekdays to avoid numeric differences between Cron dialects. Use Preview next runs before saving"
      }
    },
    "rawPlaceholder": {
      "locales": {
        "zh": "例如：0 45 12 30 8 ? 2026 或 @daily",
        "en": "For example: 0 45 12 30 8 ? 2026 or @daily"
      }
    },
    "rawHelp": {
      "locales": {
        "zh": "原文模式用于粘贴六段、七段表达式或 @daily 等宏。切换回分段编辑前，表达式必须包含六个或七个字段",
        "en": "Use raw mode for six-field or seven-field expressions and macros such as @daily. Six or seven fields are required before switching back"
      }
    },
    "segmentUnavailable": {
      "locales": {
        "zh": "当前内容是宏或尚未形成六段/七段表达式，请继续使用原文模式编辑",
        "en": "This is a macro or is not yet a six-field or seven-field expression. Continue editing it in raw mode"
      }
    },
    "currentExpression": {
      "locales": {
        "zh": "当前表达式",
        "en": "Current expression"
      }
    }
  },
  "excel-preview": {
    "sheetSwitch": {
      "locales": {
        "zh": "切换工作表",
        "en": "Switch Sheet"
      }
    },
    "truncatedNotice": {
      "locales": {
        "zh": "文件较大，当前默认展示前 {{rows}} 行、{{cols}} 列（原表 {{totalRows}} 行、{{totalColumns}} 列）；可使用上方筛选检索全表数据，或下载查看完整内容",
        "en": "Large file: showing the first {{rows}} rows and {{cols}} columns by default (original sheet has {{totalRows}} rows and {{totalColumns}} columns). Use filters above to search the full sheet or download for complete content"
      },
      "insert": true
    },
    "filteredTruncatedNotice": {
      "locales": {
        "zh": "共命中 {{matchedRows}} 条记录，当前展示前 {{rows}} 条，请增加筛选条件缩小范围或下载完整文件",
        "en": "{{matchedRows}} rows matched; showing the first {{rows}}. Refine your filters or download the full file"
      },
      "insert": true
    },
    "scanTruncatedNotice": {
      "locales": {
        "zh": "工作表行数超过上限，仅对前 {{scanLimit}} 行执行检索与筛选，完整内容请下载查看",
        "en": "Sheet exceeds scan limit; filtering covers the first {{scanLimit}} rows only. Download to view all data"
      },
      "insert": true
    },
    "pageIndicator": {
      "locales": {
        "zh": "第 {{current}} / {{total}} 页",
        "en": "Page {{current}} of {{total}}"
      },
      "insert": true
    },
    "pageRangeSummary": {
      "locales": {
        "zh": "第 {{from}}–{{to}} 条，共命中 {{matched}} 条",
        "en": "{{from}}–{{to}} of {{matched}} rows"
      },
      "insert": true
    },
    "previousPage": {
      "locales": {
        "zh": "上一页",
        "en": "Previous page"
      }
    },
    "nextPage": {
      "locales": {
        "zh": "下一页",
        "en": "Next page"
      }
    },
    "searchPlaceholder": {
      "locales": {
        "zh": "搜索当前工作表内容...",
        "en": "Search current sheet..."
      }
    },
    "clearSearch": {
      "locales": {
        "zh": "清空搜索",
        "en": "Clear search"
      }
    },
    "addFilter": {
      "locales": {
        "zh": "列筛选",
        "en": "Filter"
      }
    },
    "selectColumnTitle": {
      "locales": {
        "zh": "选择要筛选的列",
        "en": "Select column to filter"
      }
    },
    "searchColumnsPlaceholder": {
      "locales": {
        "zh": "搜索列名或列字母...",
        "en": "Search column name or letter..."
      }
    },
    "noMatchingColumns": {
      "locales": {
        "zh": "未找到匹配的列",
        "en": "No matching columns"
      }
    },
    "backToColumns": {
      "locales": {
        "zh": "返回列列表",
        "en": "Back to columns"
      }
    },
    "headerRowLabel": {
      "locales": {
        "zh": "表头",
        "en": "Header"
      }
    },
    "headerRowAuto": {
      "locales": {
        "zh": "第 {{row}} 行（自动）",
        "en": "Row {{row}} (Auto)"
      },
      "insert": true
    },
    "headerRowNumber": {
      "locales": {
        "zh": "第 {{row}} 行",
        "en": "Row {{row}}"
      },
      "insert": true
    },
    "headerRowNone": {
      "locales": {
        "zh": "无表头",
        "en": "No header"
      }
    },
    "totalRowsCount": {
      "locales": {
        "zh": "共 {{total}} 行",
        "en": "{{total}} rows"
      },
      "insert": true
    },
    "matchedRowsCount": {
      "locales": {
        "zh": "命中 {{matched}} / {{total}} 行",
        "en": "{{matched}} / {{total}} rows"
      },
      "insert": true
    },
    "resetFilters": {
      "locales": {
        "zh": "重置",
        "en": "Reset"
      }
    },
    "activeFiltersLabel": {
      "locales": {
        "zh": "已选条件",
        "en": "Active filters"
      }
    },
    "clearAllFilters": {
      "locales": {
        "zh": "清空全部",
        "en": "Clear all"
      }
    },
    "sortAsc": {
      "locales": {
        "zh": "升序",
        "en": "Asc"
      }
    },
    "sortDesc": {
      "locales": {
        "zh": "降序",
        "en": "Desc"
      }
    },
    "sortChipAsc": {
      "locales": {
        "zh": "排序: {{column}} 升序",
        "en": "Sort: {{column}} Asc"
      },
      "insert": true
    },
    "sortChipDesc": {
      "locales": {
        "zh": "排序: {{column}} 降序",
        "en": "Sort: {{column}} Desc"
      },
      "insert": true
    },
    "typeText": {
      "locales": {
        "zh": "文本",
        "en": "Text"
      }
    },
    "typeNumber": {
      "locales": {
        "zh": "数值",
        "en": "Number"
      }
    },
    "typeDate": {
      "locales": {
        "zh": "日期",
        "en": "Date"
      }
    },
    "typeBoolean": {
      "locales": {
        "zh": "布尔",
        "en": "Boolean"
      }
    },
    "tabByValue": {
      "locales": {
        "zh": "按值筛选",
        "en": "By values"
      }
    },
    "tabByCondition": {
      "locales": {
        "zh": "按条件筛选",
        "en": "By condition"
      }
    },
    "searchValuesPlaceholder": {
      "locales": {
        "zh": "搜索候选项...",
        "en": "Search values..."
      }
    },
    "selectAll": {
      "locales": {
        "zh": "全选",
        "en": "Select all"
      }
    },
    "clearSelection": {
      "locales": {
        "zh": "清空",
        "en": "Clear"
      }
    },
    "blankValue": {
      "locales": {
        "zh": "（空白）",
        "en": "(Blank)"
      }
    },
    "noDistinctValues": {
      "locales": {
        "zh": "暂无可选项",
        "en": "No values available"
      }
    },
    "distinctTruncatedNotice": {
      "locales": {
        "zh": "仅展示前 {{shown}} 项（共 {{total}} 项），请输入关键字搜索更多值",
        "en": "Showing first {{shown}} of {{total}} values. Search to narrow down"
      },
      "insert": true
    },
    "operatorLabel": {
      "locales": {
        "zh": "条件",
        "en": "Condition"
      }
    },
    "valuePlaceholder": {
      "locales": {
        "zh": "输入筛选值...",
        "en": "Enter value..."
      }
    },
    "minValuePlaceholder": {
      "locales": {
        "zh": "最小值",
        "en": "Min"
      }
    },
    "maxValuePlaceholder": {
      "locales": {
        "zh": "最大值",
        "en": "Max"
      }
    },
    "rangeSeparator": {
      "locales": {
        "zh": "至",
        "en": "to"
      }
    },
    "invalidNumberError": {
      "locales": {
        "zh": "请输入有效的数值",
        "en": "Please enter a valid number"
      }
    },
    "invalidRangeError": {
      "locales": {
        "zh": "起始值不能大于结束值",
        "en": "Start value cannot be greater than end value"
      }
    },
    "requiredValueError": {
      "locales": {
        "zh": "请输入筛选条件值",
        "en": "Please enter a filter value"
      }
    },
    "clearColumnFilter": {
      "locales": {
        "zh": "清除本列",
        "en": "Clear column"
      }
    },
    "cancel": {
      "locales": {
        "zh": "取消",
        "en": "Cancel"
      }
    },
    "apply": {
      "locales": {
        "zh": "应用",
        "en": "Apply"
      }
    },
    "selectedCountSummary": {
      "locales": {
        "zh": "已选 {{count}} 项",
        "en": "{{count}} selected"
      },
      "insert": true
    },
    "excludedCountSummary": {
      "locales": {
        "zh": "排除 {{count}} 项",
        "en": "{{count}} excluded"
      },
      "insert": true
    },
    "emptyFilterTitle": {
      "locales": {
        "zh": "未找到符合筛选条件的数据",
        "en": "No matching rows found"
      }
    },
    "emptyFilterAction": {
      "locales": {
        "zh": "清空全部筛选",
        "en": "Clear all filters"
      }
    },
    "emptySheetTitle": {
      "locales": {
        "zh": "当前工作表没有数据",
        "en": "This sheet is empty"
      }
    },
    "columnFilterAriaLabel": {
      "locales": {
        "zh": "筛选或排序 {{column}}",
        "en": "Filter or sort {{column}}"
      },
      "insert": true
    },
    "opContains": {
      "locales": {
        "zh": "包含",
        "en": "Contains"
      }
    },
    "opNotContains": {
      "locales": {
        "zh": "不包含",
        "en": "Does not contain"
      }
    },
    "opEquals": {
      "locales": {
        "zh": "等于",
        "en": "Equals"
      }
    },
    "opNotEquals": {
      "locales": {
        "zh": "不等于",
        "en": "Not equals"
      }
    },
    "opStartsWith": {
      "locales": {
        "zh": "开头是",
        "en": "Starts with"
      }
    },
    "opEndsWith": {
      "locales": {
        "zh": "结尾是",
        "en": "Ends with"
      }
    },
    "opIsEmpty": {
      "locales": {
        "zh": "为空",
        "en": "Is empty"
      }
    },
    "opIsNotEmpty": {
      "locales": {
        "zh": "非空",
        "en": "Is not empty"
      }
    },
    "opEq": {
      "locales": {
        "zh": "等于 (=)",
        "en": "Equals (=)"
      }
    },
    "opNeq": {
      "locales": {
        "zh": "不等于 (≠)",
        "en": "Not equals (≠)"
      }
    },
    "opGt": {
      "locales": {
        "zh": "大于 (>)",
        "en": "Greater than (>)"
      }
    },
    "opGte": {
      "locales": {
        "zh": "大于等于 (≥)",
        "en": "Greater or equal (≥)"
      }
    },
    "opLt": {
      "locales": {
        "zh": "小于 (<)",
        "en": "Less than (<)"
      }
    },
    "opLte": {
      "locales": {
        "zh": "小于等于 (≤)",
        "en": "Less or equal (≤)"
      }
    },
    "opBetween": {
      "locales": {
        "zh": "介于",
        "en": "Between"
      }
    },
    "opOn": {
      "locales": {
        "zh": "等于日期",
        "en": "On"
      }
    },
    "opBefore": {
      "locales": {
        "zh": "早于",
        "en": "Before"
      }
    },
    "opAfter": {
      "locales": {
        "zh": "晚于",
        "en": "After"
      }
    },
    "opIsTrue": {
      "locales": {
        "zh": "为 TRUE",
        "en": "Is TRUE"
      }
    },
    "opIsFalse": {
      "locales": {
        "zh": "为 FALSE",
        "en": "Is FALSE"
      }
    }
  },
  "excel-preview-too-large": {
    "title": {
      "locales": {
        "zh": "文件过大，已停止在线预览",
        "en": "File too large for online preview"
      }
    },
    "description": {
      "locales": {
        "zh": "{{fileName}} 大小为 {{size}}，超过在线预览上限 {{limit}}。直接解析会让浏览器占用数 GB 内存并卡死页面，请下载后查看",
        "en": "{{fileName}} is {{size}}, which exceeds the {{limit}} online preview limit. Parsing it would exhaust several GB of browser memory and freeze the page. Please download it"
      },
      "insert": true
    },
    "unknownFileName": {
      "locales": {
        "zh": "该文件",
        "en": "This file"
      }
    },
    "download": {
      "locales": {
        "zh": "下载文件",
        "en": "Download file"
      }
    }
  },
  "execution-origin-notice": {
    "asyncFollowup": {
      "locales": {
        "zh": "异步任务后续回复",
        "en": "Async task follow-up"
      }
    },
    "goalContinuation": {
      "locales": {
        "zh": "目标续跑",
        "en": "Goal continuation"
      }
    },
    "subagentTask": {
      "locales": {
        "zh": "子智能体任务",
        "en": "Subagent task"
      }
    },
    "subagentAsync": {
      "locales": {
        "zh": "子智能体异步执行结果",
        "en": "Subagent async result"
      }
    },
    "collaboration": {
      "locales": {
        "zh": "协作子智能体执行轮已结束",
        "en": "Collaboration run finished"
      }
    },
    "subagentReply": {
      "locales": {
        "zh": "子智能体回复",
        "en": "Subagent reply"
      }
    },
    "subagentSteer": {
      "locales": {
        "zh": "子智能体插话",
        "en": "Subagent interjection"
      }
    },
    "contextCompression": {
      "locales": {
        "zh": "上下文压缩",
        "en": "Compacting context"
      }
    },
    "scheduleWakeup": {
      "locales": {
        "zh": "定时调度",
        "en": "Scheduled task"
      }
    }
  },
  "file-preview-sheet": {
    "title": {
      "locales": {
        "zh": "文件预览",
        "en": "File Preview"
      }
    },
    "subtitle": {
      "locales": {
        "zh": "查看文件内容",
        "en": "View file content"
      }
    },
    "noFile": {
      "locales": {
        "zh": "未选择文件",
        "en": "No file selected"
      }
    },
    "loadError": {
      "locales": {
        "zh": "文件加载失败",
        "en": "Failed to load file"
      }
    },
    "close": {
      "locales": {
        "zh": "关闭预览",
        "en": "Close preview"
      }
    },
    "referenceEdit": {
      "locales": {
        "zh": "引用为参考图",
        "en": "Use as reference"
      }
    },
    "regionRepaint": {
      "locales": {
        "zh": "局部重绘",
        "en": "Region repaint"
      }
    },
    "boxGuidedEdit": {
      "locales": {
        "zh": "局部修改",
        "en": "Edit region"
      }
    }
  },
  "goal-demo": {
    "title": {
      "locales": {
        "zh": "目标模式",
        "en": "Goal lifecycle"
      }
    },
    "objective": {
      "locales": {
        "zh": "目标正文",
        "en": "Objective"
      }
    },
    "description": {
      "locales": {
        "zh": "通过目标组件管理当前会话的目标及历史",
        "en": "Manage the conversation goal and history with the goal components"
      }
    },
    "simulation": {
      "locales": {
        "zh": "本地模拟目标控制和历史，不执行真实 Agent 任务",
        "en": "Simulated goal controls and history; no real Agent tasks are executed"
      }
    },
    "placeholder": {
      "locales": {
        "zh": "例如：整理本季度销售数据并输出分析报告",
        "en": "For example: analyze quarterly sales and prepare a report"
      }
    },
    "create": {
      "locales": {
        "zh": "创建目标",
        "en": "Create goal"
      }
    },
    "creating": {
      "locales": {
        "zh": "正在创建",
        "en": "Creating"
      }
    },
    "created": {
      "locales": {
        "zh": "目标已创建",
        "en": "Goal created"
      }
    },
    "refresh": {
      "locales": {
        "zh": "刷新目标",
        "en": "Refresh goal"
      }
    },
    "unsupported": {
      "locales": {
        "zh": "当前渠道未启用目标能力",
        "en": "Goal mode is unavailable for this channel"
      }
    }
  },
  "image-edit-intent-bar": {
    "repaintSelected": {
      "locales": {
        "zh": "局部修改",
        "en": "Edit region"
      }
    },
    "lockSelected": {
      "locales": {
        "zh": "区域锁定",
        "en": "Lock region"
      }
    },
    "referenceEdit": {
      "locales": {
        "zh": "参考图",
        "en": "Reference"
      }
    },
    "boxCount": {
      "locales": {
        "zh": "{{count}} 个选区",
        "en": "{{count}} region(s)"
      },
      "insert": true
    },
    "brushMask": {
      "locales": {
        "zh": "画笔蒙版",
        "en": "Brush mask"
      }
    },
    "editRegion": {
      "locales": {
        "zh": "编辑选区",
        "en": "Edit region"
      }
    },
    "removeIntent": {
      "locales": {
        "zh": "移除",
        "en": "Remove"
      }
    }
  },
  "image-mask-editor-dialog": {
    "title": {
      "locales": {
        "zh": "选择编辑区域",
        "en": "Select edit region"
      }
    },
    "boxGuidedTitle": {
      "locales": {
        "zh": "涂抹修改区域",
        "en": "Brush edit region"
      }
    },
    "repaintSelected": {
      "locales": {
        "zh": "局部重绘",
        "en": "Repaint selected"
      }
    },
    "lockSelected": {
      "locales": {
        "zh": "区域锁定",
        "en": "Lock selected"
      }
    },
    "repaintHint": {
      "locales": {
        "zh": "蓝色高亮区域将按指令重绘，其余区域保持不变",
        "en": "Highlighted area will be repainted; the rest stays unchanged"
      }
    },
    "lockHint": {
      "locales": {
        "zh": "清晰高亮区域将被锁定保护，暗色斜纹区域将按指令重绘",
        "en": "Highlighted area will be locked; shaded area will be repainted"
      }
    },
    "boxGuidedBanner": {
      "locales": {
        "zh": "当前模型为指令式改图，涂抹区域用于精确定位修改位置，选区外不做像素级冻结",
        "en": "This model uses instruction-guided editing; brushed regions guide target placement without pixel-level locking outside the selection"
      }
    },
    "rectTool": {
      "locales": {
        "zh": "矩形框选",
        "en": "Rectangle"
      }
    },
    "brushTool": {
      "locales": {
        "zh": "自由画笔",
        "en": "Brush"
      }
    },
    "eraserTool": {
      "locales": {
        "zh": "橡皮擦",
        "en": "Eraser"
      }
    },
    "brushSize": {
      "locales": {
        "zh": "笔刷大小",
        "en": "Brush size"
      }
    },
    "undo": {
      "locales": {
        "zh": "撤销",
        "en": "Undo"
      }
    },
    "redo": {
      "locales": {
        "zh": "重做",
        "en": "Redo"
      }
    },
    "clear": {
      "locales": {
        "zh": "清空选区",
        "en": "Clear"
      }
    },
    "zoomIn": {
      "locales": {
        "zh": "放大",
        "en": "Zoom in"
      }
    },
    "zoomOut": {
      "locales": {
        "zh": "缩小",
        "en": "Zoom out"
      }
    },
    "resetView": {
      "locales": {
        "zh": "重置视图",
        "en": "Reset view"
      }
    },
    "panHint": {
      "locales": {
        "zh": "按住空格拖拽可平移画布",
        "en": "Hold Space and drag to pan"
      }
    },
    "loadingImage": {
      "locales": {
        "zh": "正在加载图片...",
        "en": "Loading image..."
      }
    },
    "loadImageError": {
      "locales": {
        "zh": "无法加载图片，请稍后重试",
        "en": "Failed to load image"
      }
    },
    "emptySelectionWarning": {
      "locales": {
        "zh": "请先在图片上框选或涂抹需要处理的区域",
        "en": "Please select or brush a region on the image first"
      }
    },
    "emptyRepaintWarning": {
      "locales": {
        "zh": "当前蒙版没有可重绘区域，请调整选区后重试",
        "en": "The mask has no editable region; please adjust your selection"
      }
    },
    "uploadMaskFailed": {
      "locales": {
        "zh": "蒙版上传失败，请稍后重试",
        "en": "Failed to upload mask, please try again"
      }
    },
    "cancel": {
      "locales": {
        "zh": "取消",
        "en": "Cancel"
      }
    },
    "confirm": {
      "locales": {
        "zh": "确认选区",
        "en": "Confirm selection"
      }
    },
    "uploading": {
      "locales": {
        "zh": "正在上传蒙版...",
        "en": "Uploading mask..."
      }
    }
  },
  "inline-citation": {
    "unknown": {
      "locales": {
        "en": "unknown",
        "zh": "未知"
      }
    },
    "previous": {
      "locales": {
        "en": "Previous",
        "zh": "上一个"
      }
    },
    "next": {
      "locales": {
        "en": "Next",
        "zh": "下一个"
      }
    }
  },
  "input-suggestion-menu": {
    "label": {
      "locales": {
        "zh": "操作与能力",
        "en": "Actions and capabilities"
      }
    },
    "selected": {
      "locales": {
        "zh": "已选中",
        "en": "Selected"
      }
    },
    "search": {
      "locales": {
        "zh": "搜索操作与能力",
        "en": "Search actions and capabilities"
      }
    },
    "noResults": {
      "locales": {
        "zh": "没有匹配的操作或能力",
        "en": "No matching actions or capabilities"
      }
    },
    "empty": {
      "locales": {
        "zh": "暂无可用操作或能力",
        "en": "No actions or capabilities available"
      }
    }
  },
  "knowledge-citation-badge": {
    "loading": {
      "locales": {
        "en": "Loading citation details...",
        "zh": "正在加载引用详情..."
      }
    },
    "empty": {
      "locales": {
        "en": "No citation details available",
        "zh": "暂无引用详情"
      }
    },
    "openReferences": {
      "locales": {
        "en": "Open references {{numbers}}",
        "zh": "打开引用 {{numbers}}"
      },
      "insert": true
    },
    "typeChunk": {
      "locales": {
        "en": "Document Chunk",
        "zh": "文档块"
      }
    },
    "typeEntity": {
      "locales": {
        "en": "Entity",
        "zh": "实体"
      }
    },
    "typeCommunity": {
      "locales": {
        "en": "Community",
        "zh": "社区"
      }
    },
    "typeClaim": {
      "locales": {
        "en": "Fact",
        "zh": "事实"
      }
    },
    "similarity": {
      "locales": {
        "en": "Similarity",
        "zh": "相似度"
      }
    },
    "sourceVector": {
      "locales": {
        "en": "Vector",
        "zh": "向量"
      }
    },
    "sourceFulltext": {
      "locales": {
        "en": "Full-text",
        "zh": "全文"
      }
    },
    "sourceHybrid": {
      "locales": {
        "en": "Hybrid",
        "zh": "混合"
      }
    },
    "sourceGraph": {
      "locales": {
        "en": "Graph",
        "zh": "图谱"
      }
    },
    "sourceTrajectory": {
      "locales": {
        "en": "Trajectory",
        "zh": "轨迹"
      }
    },
    "sourceDirect": {
      "locales": {
        "en": "Direct reference",
        "zh": "直接引用"
      }
    },
    "fromSubchunk": {
      "locales": {
        "en": "Sub-chunk match",
        "zh": "子块命中"
      }
    },
    "subchunkCount": {
      "locales": {
        "en": "{{count}} sub-chunks matched",
        "zh": "{{count}} 个子块命中"
      },
      "insert": true
    }
  },
  "knowledge-citation-sheet": {
    "title": {
      "locales": {
        "en": "References",
        "zh": "参考引用"
      }
    },
    "description": {
      "locales": {
        "en": "{{count}} references in this answer. {{activeCount}} are used here",
        "zh": "本次回答共 {{count}} 条引用，其中 {{activeCount}} 条用于当前位置"
      },
      "insert": true
    },
    "currentSection": {
      "locales": {
        "en": "Used here",
        "zh": "当前位置引用"
      }
    },
    "otherSection": {
      "locales": {
        "en": "Other references",
        "zh": "其他引用"
      }
    },
    "currentLabel": {
      "locales": {
        "en": "Current",
        "zh": "当前引用"
      }
    },
    "loadingLabel": {
      "locales": {
        "en": "Loading references",
        "zh": "正在加载引用"
      }
    },
    "empty": {
      "locales": {
        "en": "No references available",
        "zh": "暂无引用"
      }
    },
    "detailUnavailable": {
      "locales": {
        "en": "Citation details are unavailable",
        "zh": "引用详情暂不可用"
      }
    },
    "sourceDeletedLabel": {
      "locales": {
        "en": "Source deleted",
        "zh": "来源已删除"
      }
    },
    "sourceDeletedDescription": {
      "locales": {
        "en": "The knowledge base this reference came from has been deleted, so its content is no longer available",
        "zh": "该引用来源的知识库已删除，引用内容不可查看"
      }
    },
    "tombstoneLabel": {
      "locales": {
        "en": "Archived",
        "zh": "已归档"
      }
    },
    "tombstoneDescription": {
      "locales": {
        "en": "This historical citation has been archived following a knowledge base restructure and the original text is no longer available",
        "zh": "该历史引用对应内容已随知识库重构归档，原文暂不可溯源"
      }
    },
    "multiHopLabel": {
      "locales": {
        "en": "Multi-hop search · Hop {{hop}}",
        "zh": "多跳搜索 · 第 {{hop}} 跳"
      },
      "insert": true
    },
    "fallbackTitle": {
      "locales": {
        "en": "Reference {{number}}",
        "zh": "引用 {{number}}"
      },
      "insert": true
    },
    "typeChunk": {
      "locales": {
        "en": "Document chunk",
        "zh": "文档片段"
      }
    },
    "typeEntity": {
      "locales": {
        "en": "Entity",
        "zh": "实体"
      }
    },
    "typeCommunity": {
      "locales": {
        "en": "Community",
        "zh": "社区"
      }
    },
    "typeClaim": {
      "locales": {
        "en": "Fact",
        "zh": "事实"
      }
    }
  },
  "link-safety": {
    "title": {
      "locales": {
        "en": "Open external link?",
        "zh": "打开外部链接？"
      }
    },
    "description": {
      "locales": {
        "en": "You are about to leave this page for an external site; make sure the link comes from a trusted source",
        "zh": "即将离开当前页面访问外部链接，请确认该链接来自可信来源"
      }
    },
    "copyLink": {
      "locales": {
        "en": "Copy link",
        "zh": "复制链接"
      }
    },
    "copySuccess": {
      "locales": {
        "en": "Link copied",
        "zh": "链接已复制"
      }
    },
    "copyFailed": {
      "locales": {
        "en": "Failed to copy the link, please try again",
        "zh": "复制链接失败，请重试"
      }
    },
    "openLink": {
      "locales": {
        "en": "Open link",
        "zh": "打开链接"
      }
    },
    "close": {
      "locales": {
        "en": "Close",
        "zh": "关闭"
      }
    }
  },
  "loader": {
    "loading": {
      "locales": {
        "en": "Loading",
        "zh": "加载中"
      }
    }
  },
  "mermaid-diagram-block": {
    "label": {
      "locales": {
        "zh": "Mermaid 图表",
        "en": "Mermaid Diagram"
      }
    },
    "scrollHint": {
      "locales": {
        "zh": "可横向滚动",
        "en": "Scroll horizontally"
      }
    },
    "scrollVerticalHint": {
      "locales": {
        "zh": "可纵向滚动",
        "en": "Scroll vertically"
      }
    },
    "scrollBothHint": {
      "locales": {
        "zh": "可横纵滚动",
        "en": "Scroll to pan"
      }
    },
    "zoomIn": {
      "locales": {
        "zh": "放大",
        "en": "Zoom in"
      }
    },
    "zoomOut": {
      "locales": {
        "zh": "缩小",
        "en": "Zoom out"
      }
    },
    "resetZoom": {
      "locales": {
        "zh": "重置缩放",
        "en": "Reset zoom"
      }
    },
    "copyCode": {
      "locales": {
        "zh": "复制源码",
        "en": "Copy source"
      }
    },
    "copied": {
      "locales": {
        "zh": "已复制",
        "en": "Copied"
      }
    },
    "downloadSvg": {
      "locales": {
        "zh": "下载 SVG",
        "en": "Download SVG"
      }
    },
    "viewFullscreen": {
      "locales": {
        "zh": "全屏查看",
        "en": "Fullscreen"
      }
    },
    "fullscreenTitle": {
      "locales": {
        "zh": "流程图全屏预览",
        "en": "Diagram Fullscreen Preview"
      }
    },
    "fullscreenHint": {
      "locales": {
        "zh": "滚轮或 +/- 缩放 · 拖拽或方向键平移 · 0 复位",
        "en": "Wheel or +/- to zoom · Drag or arrows to pan · 0 to reset"
      }
    },
    "rendering": {
      "locales": {
        "zh": "正在绘制图表...",
        "en": "Rendering diagram..."
      }
    },
    "renderError": {
      "locales": {
        "zh": "图表渲染失败，已回退展示原始源码",
        "en": "Failed to render diagram; showing source code"
      }
    }
  },
  "message": {
    "previousBranch": {
      "locales": {
        "en": "Previous branch",
        "zh": "上一个分支"
      }
    },
    "nextBranch": {
      "locales": {
        "en": "Next branch",
        "zh": "下一个分支"
      }
    },
    "branchOfTotal": {
      "locales": {
        "en": "{{current}} of {{total}}",
        "zh": "第 {{current}} / {{total}} 个分支"
      },
      "insert": true
    },
    "copy": {
      "locales": {
        "en": "Copy",
        "zh": "复制"
      }
    },
    "copied": {
      "locales": {
        "en": "Copied to clipboard",
        "zh": "已复制到剪贴板"
      }
    },
    "copyFailed": {
      "locales": {
        "en": "Copy failed",
        "zh": "复制失败"
      }
    }
  },
  "message-context-usage-ring": {
    "usageLabel": {
      "locales": {
        "en": "Current message context usage: {{percentage}}",
        "zh": "当前消息上下文占模型上下文窗口的比例：{{percentage}}"
      },
      "insert": true
    },
    "compactDescription": {
      "locales": {
        "en": "This conversation is using {{percentage}} of the model context window. Compressing will summarize earlier context to reduce usage, which may omit some details",
        "zh": "当前对话已使用模型上下文窗口的 {{percentage}}。压缩会将较早的上下文归纳为摘要以降低占用，可能会省略部分细节"
      },
      "insert": true
    },
    "lowUsageDescription": {
      "locales": {
        "en": "This conversation is using {{percentage}} of the model context window. There is still sufficient context available, so compression is not recommended. If you continue, earlier context will be summarized and some details may be omitted",
        "zh": "当前对话已使用模型上下文窗口的 {{percentage}}，上下文余量充足，暂不建议压缩。若仍继续压缩，较早的上下文会被归纳为摘要，可能会省略部分细节"
      },
      "insert": true
    },
    "refreshContext": {
      "locales": {
        "en": "Refresh",
        "zh": "刷新用量"
      }
    },
    "refreshFailed": {
      "locales": {
        "en": "Failed to refresh context usage. Please try again",
        "zh": "刷新上下文用量失败，请稍后重试"
      }
    },
    "compactNow": {
      "locales": {
        "en": "Compress now",
        "zh": "立即压缩上下文"
      }
    },
    "compactSucceeded": {
      "locales": {
        "en": "Context compressed",
        "zh": "上下文已压缩"
      }
    },
    "compactFailed": {
      "locales": {
        "en": "Failed to compress context. Please try again",
        "zh": "压缩上下文失败，请稍后重试"
      }
    }
  },
  "message-navigator": {
    "jumpToMessage": {
      "locales": {
        "en": "Jump to message {{index}}",
        "zh": "跳转到第 {{index}} 条消息"
      },
      "insert": true
    }
  },
  "message-view-switcher": {
    "viewLabel": {
      "locales": {
        "en": "View",
        "zh": "视图"
      }
    },
    "compactView": {
      "locales": {
        "en": "Highlights",
        "zh": "重点"
      }
    },
    "fullView": {
      "locales": {
        "en": "All",
        "zh": "全部"
      }
    },
    "storageError": {
      "locales": {
        "en": "View preference could not be saved",
        "zh": "视图偏好保存失败"
      }
    },
    "storageErrorDescription": {
      "locales": {
        "en": "Your selected view is kept for this session, but may reset when you reload",
        "zh": "当前选择已保留，刷新页面后可能恢复默认视图"
      }
    },
    "compactViewDescription": {
      "locales": {
        "en": "Show important replies, important tools, and tool summaries",
        "zh": "仅显示重要回复、重要工具和工具执行摘要"
      }
    },
    "fullViewDescription": {
      "locales": {
        "en": "Show reasoning, regular replies, and the complete tool execution process",
        "zh": "显示思考消息、普通回复和完整工具执行过程"
      }
    }
  },
  "optional-capabilities": {
    "previewUnavailable": {
      "locales": {
        "zh": "安装文件预览能力后可在此查看文件",
        "en": "Install file previews to view this file"
      }
    },
    "download": {
      "locales": {
        "zh": "下载文件",
        "en": "Download file"
      }
    },
    "downloadError": {
      "locales": {
        "zh": "文件下载失败",
        "en": "File download failed"
      }
    },
    "chartUnavailable": {
      "locales": {
        "zh": "安装图表能力后可显示图表，当前可查看数据表",
        "en": "Install charts to render this chart, or view the data table"
      }
    },
    "showTable": {
      "locales": {
        "zh": "查看数据表",
        "en": "View data table"
      }
    }
  },
  "pagination": {
    "previous": {
      "locales": {
        "en": "Previous",
        "zh": "上一页"
      }
    },
    "next": {
      "locales": {
        "en": "Next",
        "zh": "下一页"
      }
    },
    "goToPreviousPage": {
      "locales": {
        "en": "Go to previous page",
        "zh": "转到上一页"
      }
    },
    "goToNextPage": {
      "locales": {
        "en": "Go to next page",
        "zh": "转到下一页"
      }
    },
    "morePages": {
      "locales": {
        "en": "More pages",
        "zh": "更多页面"
      }
    }
  },
  "plan": {
    "toggle": {
      "locales": {
        "en": "Toggle plan",
        "zh": "切换计划"
      }
    }
  },
  "plan-approval-block": {
    "approve": {
      "locales": {
        "en": "Approve & start",
        "zh": "批准并开始执行"
      }
    },
    "approveWithNote": {
      "locales": {
        "en": "Approve with note",
        "zh": "附带说明批准执行"
      }
    },
    "requestChanges": {
      "locales": {
        "en": "Request changes",
        "zh": "要求修改"
      }
    },
    "submitChanges": {
      "locales": {
        "en": "Send revision feedback",
        "zh": "提交修改意见"
      }
    },
    "submitting": {
      "locales": {
        "en": "Submitting...",
        "zh": "提交中..."
      }
    },
    "rejectWithNote": {
      "locales": {
        "en": "Reject with note",
        "zh": "拒绝并说明"
      }
    },
    "awaitingApproval": {
      "locales": {
        "en": "Awaiting approval",
        "zh": "待审批"
      }
    },
    "approvalSubmitted": {
      "locales": {
        "en": "Response submitted",
        "zh": "已提交审批"
      }
    },
    "approved": {
      "locales": {
        "en": "Approved",
        "zh": "已批准"
      }
    },
    "approvedSummary": {
      "locales": {
        "en": "Approved — execution resumed",
        "zh": "已批准执行"
      }
    },
    "rejected": {
      "locales": {
        "en": "Revision requested",
        "zh": "已退回修改"
      }
    },
    "rejectedSummary": {
      "locales": {
        "en": "Sent back for revision",
        "zh": "已退回修改"
      }
    },
    "feedbackPlaceholder": {
      "locales": {
        "en": "Type revision feedback or an execution note (Ctrl/Cmd + Enter to request changes)...",
        "zh": "输入修改意见（退回修改）或补充微调说明（附带说明批准），Ctrl/Cmd + Enter 提交修改意见..."
      }
    },
    "cancel": {
      "locales": {
        "en": "Cancel",
        "zh": "取消"
      }
    },
    "loadingPlan": {
      "locales": {
        "en": "Loading plan...",
        "zh": "加载计划中..."
      }
    },
    "planLoadError": {
      "locales": {
        "en": "Failed to load plan",
        "zh": "计划加载失败"
      }
    },
    "remaining": {
      "locales": {
        "en": "{{duration}} remaining",
        "zh": "剩余 {{duration}}"
      },
      "insert": true
    },
    "timeout": {
      "locales": {
        "en": "Approval timed out",
        "zh": "审批已超时"
      }
    },
    "timeoutHint": {
      "locales": {
        "en": "This plan approval timed out. Send a message to generate a new plan.",
        "zh": "审批已超时，请发送消息重新生成计划。"
      }
    },
    "disconnectedRecoveryHint": {
      "locales": {
        "en": "The connection was interrupted. You can still approve to continue or request changes.",
        "zh": "执行连接已中断，可在此继续批准执行或提出修改意见。"
      }
    },
    "timeoutRecoveryHint": {
      "locales": {
        "en": "Approval timed out. You can still approve to continue or request changes.",
        "zh": "计划审批已超时，可在此继续批准执行或提出修改意见。"
      }
    },
    "resumeApprove": {
      "locales": {
        "en": "Approve & continue",
        "zh": "批准并继续执行"
      }
    },
    "resumeApproveWithNote": {
      "locales": {
        "en": "Approve with note & continue",
        "zh": "附带说明批准并继续"
      }
    },
    "resumeRequestChanges": {
      "locales": {
        "en": "Request changes",
        "zh": "提出修改意见"
      }
    },
    "blocked": {
      "locales": {
        "en": "Revision requested",
        "zh": "已退回修改"
      }
    },
    "skipped": {
      "locales": {
        "en": "Interrupted",
        "zh": "已中断"
      }
    },
    "planTitle": {
      "locales": {
        "en": "Execution Plan",
        "zh": "执行计划"
      }
    },
    "versionBadge": {
      "locales": {
        "en": "v{{version}}",
        "zh": "v{{version}}"
      },
      "insert": true
    },
    "latestBadge": {
      "locales": {
        "en": "Latest",
        "zh": "最新版"
      }
    },
    "viewFullscreen": {
      "locales": {
        "en": "Read in dialog",
        "zh": "全屏阅读"
      }
    },
    "openInWorkspace": {
      "locales": {
        "en": "Open in workspace",
        "zh": "在工作区展开"
      }
    },
    "copyPlan": {
      "locales": {
        "en": "Copy plan",
        "zh": "复制计划"
      }
    },
    "copiedPlan": {
      "locales": {
        "en": "Plan copied",
        "zh": "已复制计划内容"
      }
    },
    "copyPlanFailed": {
      "locales": {
        "en": "Copy failed",
        "zh": "复制失败"
      }
    },
    "noContent": {
      "locales": {
        "en": "No plan content",
        "zh": "暂无计划内容"
      }
    },
    "togglePlanCard": {
      "locales": {
        "en": "Toggle plan card",
        "zh": "展开或收起计划卡片"
      }
    }
  },
  "plan-document-renderer": {
    "summaryBadge": {
      "locales": {
        "en": "Plan Overview",
        "zh": "计划概览"
      }
    },
    "riskLow": {
      "locales": {
        "en": "Low risk",
        "zh": "低风险"
      }
    },
    "riskMedium": {
      "locales": {
        "en": "Moderate risk",
        "zh": "需关注风险"
      }
    },
    "riskHigh": {
      "locales": {
        "en": "High risk · irreversible changes",
        "zh": "高风险 · 含不可逆变更"
      }
    },
    "assumptionsTitle": {
      "locales": {
        "en": "Verified assumptions",
        "zh": "前置前提与范围边界"
      }
    },
    "chartDefaultTitle": {
      "locales": {
        "en": "Quantitative Comparison",
        "zh": "定量数据对比"
      }
    },
    "chartLoading": {
      "locales": {
        "en": "Loading chart...",
        "zh": "图表加载中..."
      }
    },
    "chartFunnelOverallRate": {
      "locales": {
        "en": "Overall conversion",
        "zh": "总转化率"
      }
    },
    "chartFunnelStepRate": {
      "locales": {
        "en": "Step conversion",
        "zh": "环节转化率"
      }
    },
    "roadmapTitle": {
      "locales": {
        "en": "Execution Roadmap",
        "zh": "实施路线图"
      }
    },
    "roadmapPhaseCount": {
      "locales": {
        "en": "{{count}} phases",
        "zh": "{{count}} 个阶段"
      },
      "insert": true
    },
    "expandAllPhases": {
      "locales": {
        "en": "Expand details",
        "zh": "展开全部细节"
      }
    },
    "collapseAllPhases": {
      "locales": {
        "en": "Collapse details",
        "zh": "收起细节"
      }
    },
    "parallelBadge": {
      "locales": {
        "en": "Parallel",
        "zh": "并行"
      }
    },
    "deliverablesLabel": {
      "locales": {
        "en": "Deliverables",
        "zh": "交付物"
      }
    },
    "stepsLabel": {
      "locales": {
        "en": "Execution steps",
        "zh": "实施步骤"
      }
    },
    "verificationLabel": {
      "locales": {
        "en": "Verification",
        "zh": "验收标准"
      }
    },
    "impactDefaultTitle": {
      "locales": {
        "en": "Change Scope & Impact",
        "zh": "变更范围与影响边界"
      }
    },
    "impactActionAdd": {
      "locales": {
        "en": "Add",
        "zh": "新增"
      }
    },
    "impactActionModify": {
      "locales": {
        "en": "Modify",
        "zh": "调整"
      }
    },
    "impactActionDelete": {
      "locales": {
        "en": "Delete",
        "zh": "删除"
      }
    },
    "impactActionKeep": {
      "locales": {
        "en": "Unchanged",
        "zh": "保持不变"
      }
    },
    "diffDefaultTitle": {
      "locales": {
        "en": "Key Changes & Specifications",
        "zh": "关键变更与规格对照"
      }
    },
    "diffItemCount": {
      "locales": {
        "en": "{{count}} items",
        "zh": "{{count}} 项对照"
      },
      "insert": true
    },
    "diffBeforeLabel": {
      "locales": {
        "en": "Before",
        "zh": "修改前"
      }
    },
    "diffAfterLabel": {
      "locales": {
        "en": "After",
        "zh": "修改后"
      }
    },
    "diffTargetSpecLabel": {
      "locales": {
        "en": "Target specification",
        "zh": "目标规格"
      }
    },
    "diffRemovedLabel": {
      "locales": {
        "en": "Removed content",
        "zh": "移除原内容"
      }
    },
    "diffReasonPrefix": {
      "locales": {
        "en": "Rationale: ",
        "zh": "依据："
      }
    },
    "wireframePresetLight": {
      "locales": {
        "en": "Light preset",
        "zh": "亮色预设"
      }
    },
    "wireframePresetDark": {
      "locales": {
        "en": "Dark preset",
        "zh": "暗色预设"
      }
    },
    "wireframePreviewTag": {
      "locales": {
        "en": "Wireframe",
        "zh": "布局草图"
      }
    },
    "wireframeSurfacePageTag": {
      "locales": {
        "en": "Page Layout",
        "zh": "版面草图"
      }
    },
    "wireframeSurfaceSlideTag": {
      "locales": {
        "en": "Slide Layout",
        "zh": "幻灯片版式"
      }
    },
    "wireframeSurfaceSheetTag": {
      "locales": {
        "en": "Sheet Layout",
        "zh": "表格看板草图"
      }
    }
  },
  "preview-error": {
    "loadError": {
      "locales": {
        "zh": "文件加载失败",
        "en": "Failed to load file"
      }
    },
    "parseError": {
      "locales": {
        "zh": "文件解析失败",
        "en": "Failed to parse file"
      }
    },
    "invalidDocxArchive": {
      "locales": {
        "zh": "Word 文件内容不完整或不是有效的 DOCX 文件，请重试或重新下载文件",
        "en": "The Word file is incomplete or is not a valid DOCX file. Retry or download it again"
      }
    },
    "invalidPptxArchive": {
      "locales": {
        "zh": "PowerPoint 文件内容不完整或不是有效的 PPTX 文件，请重试或重新下载文件",
        "en": "The PowerPoint file is incomplete or is not a valid PPTX file. Retry or download it again"
      }
    },
    "retry": {
      "locales": {
        "zh": "重试",
        "en": "Retry"
      }
    }
  },
  "preview-loading": {
    "loading": {
      "locales": {
        "zh": "正在加载文件...",
        "en": "Loading file..."
      }
    }
  },
  "preview-toolbar": {
    "zoomIn": {
      "locales": {
        "zh": "放大",
        "en": "Zoom In"
      }
    },
    "zoomOut": {
      "locales": {
        "zh": "缩小",
        "en": "Zoom Out"
      }
    },
    "rotateLeft": {
      "locales": {
        "zh": "向左旋转",
        "en": "Rotate Left"
      }
    },
    "rotateRight": {
      "locales": {
        "zh": "向右旋转",
        "en": "Rotate Right"
      }
    },
    "fullscreen": {
      "locales": {
        "zh": "全屏",
        "en": "Fullscreen"
      }
    },
    "exitFullscreen": {
      "locales": {
        "zh": "退出全屏",
        "en": "Exit Fullscreen"
      }
    },
    "prevPage": {
      "locales": {
        "zh": "上一页",
        "en": "Previous Page"
      }
    },
    "nextPage": {
      "locales": {
        "zh": "下一页",
        "en": "Next Page"
      }
    },
    "pageOf": {
      "locales": {
        "zh": "第 {{current}} 页 / 共 {{total}} 页",
        "en": "Page {{current}} of {{total}}"
      },
      "insert": true
    },
    "download": {
      "locales": {
        "zh": "下载",
        "en": "Download"
      }
    }
  },
  "preview-unsupported": {
    "unsupportedTitle": {
      "locales": {
        "zh": "该格式暂不支持在线预览",
        "en": "This format does not support online preview"
      }
    },
    "unsupportedDescription": {
      "locales": {
        "zh": "不支持 {{fileName}} 文件类型，请下载后查看",
        "en": "{{fileName}} is not supported for online preview, please download"
      },
      "insert": true
    },
    "unsupportedDescriptionGeneric": {
      "locales": {
        "zh": "不支持此文件类型，请下载后查看",
        "en": "This file type is not supported, please download"
      }
    },
    "download": {
      "locales": {
        "zh": "下载",
        "en": "Download"
      }
    }
  },
  "process-group": {
    "search": {
      "locales": {
        "zh": "搜索",
        "en": "Search"
      }
    },
    "read": {
      "locales": {
        "zh": "读取",
        "en": "Read"
      }
    },
    "write": {
      "locales": {
        "zh": "写入",
        "en": "Write"
      }
    },
    "update": {
      "locales": {
        "zh": "修改",
        "en": "Update"
      }
    },
    "delete": {
      "locales": {
        "zh": "删除",
        "en": "Delete"
      }
    },
    "execute": {
      "locales": {
        "zh": "执行",
        "en": "Execute"
      }
    },
    "interact": {
      "locales": {
        "zh": "交互",
        "en": "Interact"
      }
    },
    "delegate": {
      "locales": {
        "zh": "委派",
        "en": "Delegate"
      }
    },
    "default": {
      "locales": {
        "zh": "调用工具",
        "en": "Call tools"
      }
    },
    "thinking": {
      "locales": {
        "zh": "思考过程",
        "en": "Reasoning"
      }
    },
    "thinkingRunning": {
      "locales": {
        "zh": "正在思考",
        "en": "Thinking"
      }
    },
    "generatingReply": {
      "locales": {
        "zh": "正在生成回复",
        "en": "Generating reply"
      }
    },
    "runningSearch": {
      "locales": {
        "zh": "正在搜索",
        "en": "Searching"
      }
    },
    "runningRead": {
      "locales": {
        "zh": "正在读取",
        "en": "Reading"
      }
    },
    "runningWrite": {
      "locales": {
        "zh": "正在写入",
        "en": "Writing"
      }
    },
    "runningUpdate": {
      "locales": {
        "zh": "正在修改",
        "en": "Updating"
      }
    },
    "runningDelete": {
      "locales": {
        "zh": "正在删除",
        "en": "Deleting"
      }
    },
    "runningExecute": {
      "locales": {
        "zh": "正在执行",
        "en": "Executing"
      }
    },
    "runningInteract": {
      "locales": {
        "zh": "等待你的操作",
        "en": "Waiting for your input"
      }
    },
    "runningDelegate": {
      "locales": {
        "zh": "正在协调子智能体",
        "en": "Coordinating subagents"
      }
    },
    "runningDefault": {
      "locales": {
        "zh": "正在调用工具",
        "en": "Calling tools"
      }
    },
    "preparingSearch": {
      "locales": {
        "zh": "准备搜索",
        "en": "Preparing to search"
      }
    },
    "preparingRead": {
      "locales": {
        "zh": "准备读取",
        "en": "Preparing to read"
      }
    },
    "preparingWrite": {
      "locales": {
        "zh": "准备写入",
        "en": "Preparing to write"
      }
    },
    "preparingUpdate": {
      "locales": {
        "zh": "准备修改",
        "en": "Preparing to update"
      }
    },
    "preparingDelete": {
      "locales": {
        "zh": "准备删除",
        "en": "Preparing to delete"
      }
    },
    "preparingExecute": {
      "locales": {
        "zh": "准备执行",
        "en": "Preparing to execute"
      }
    },
    "preparingInteract": {
      "locales": {
        "zh": "准备与你交互",
        "en": "Preparing to interact"
      }
    },
    "preparingDelegate": {
      "locales": {
        "zh": "准备协调子智能体",
        "en": "Preparing to coordinate subagents"
      }
    },
    "preparingDefault": {
      "locales": {
        "zh": "准备调用工具",
        "en": "Preparing to call tools"
      }
    },
    "doneSearch": {
      "locales": {
        "zh": "已搜索",
        "en": "Searched"
      }
    },
    "doneRead": {
      "locales": {
        "zh": "已读取",
        "en": "Read"
      }
    },
    "doneWrite": {
      "locales": {
        "zh": "已写入",
        "en": "Wrote"
      }
    },
    "doneUpdate": {
      "locales": {
        "zh": "已修改",
        "en": "Updated"
      }
    },
    "doneDelete": {
      "locales": {
        "zh": "已删除",
        "en": "Deleted"
      }
    },
    "doneExecute": {
      "locales": {
        "zh": "已执行",
        "en": "Executed"
      }
    },
    "doneInteract": {
      "locales": {
        "zh": "已与用户交互",
        "en": "Interacted with the user"
      }
    },
    "doneDelegate": {
      "locales": {
        "zh": "已协调子智能体",
        "en": "Coordinated subagents"
      }
    },
    "doneDefault": {
      "locales": {
        "zh": "已调用工具",
        "en": "Called tools"
      }
    },
    "doneThinking": {
      "locales": {
        "zh": "已完成分析",
        "en": "Analysis completed"
      }
    },
    "doneJoinTwo": {
      "locales": {
        "zh": "{{first}}并{{second}}",
        "en": "{{first}} and {{second}}"
      },
      "insert": true
    },
    "doneSeparator": {
      "locales": {
        "zh": "，",
        "en": ", "
      }
    },
    "doneSharedPrefix": {
      "locales": {
        "zh": "已",
        "en": ""
      }
    },
    "doneMore": {
      "locales": {
        "zh": "{{title}}等",
        "en": "{{title}}, and more"
      },
      "insert": true
    },
    "attention": {
      "locales": {
        "zh": "需要关注 · {{activity}}",
        "en": "Needs attention · {{activity}}"
      },
      "insert": true
    },
    "separator": {
      "locales": {
        "zh": "、",
        "en": ", "
      }
    },
    "more": {
      "locales": {
        "zh": "等",
        "en": " and more"
      }
    },
    "expand": {
      "locales": {
        "zh": "展开过程组",
        "en": "Expand process group"
      }
    },
    "collapse": {
      "locales": {
        "zh": "收起过程组",
        "en": "Collapse process group"
      }
    },
    "processMessageFallback": {
      "locales": {
        "zh": "过程说明",
        "en": "Process note"
      }
    }
  },
  "prompt-input": {
    "addFiles": {
      "locales": {
        "en": "Add photos or files",
        "zh": "添加图片或文件"
      }
    },
    "uploadFiles": {
      "locales": {
        "en": "Upload files",
        "zh": "上传文件"
      }
    },
    "placeholder": {
      "locales": {
        "en": "What would you like to know?",
        "zh": "想要了解什么？"
      }
    },
    "stop": {
      "locales": {
        "en": "Stop",
        "zh": "停止"
      }
    },
    "submit": {
      "locales": {
        "en": "Submit",
        "zh": "发送"
      }
    },
    "unsupportedFileTypes": {
      "locales": {
        "en": "The following file types are not supported: {{files}}. Please check",
        "zh": "以下文件类型不受支持：{{files}}，请检查"
      },
      "insert": true
    },
    "allFilesExceedSize": {
      "locales": {
        "en": "All files exceed the maximum size",
        "zh": "所有文件超出最大大小限制"
      }
    },
    "tooManyFiles": {
      "locales": {
        "en": "Too many files. Some were not added",
        "zh": "文件过多，部分未添加"
      }
    }
  },
  "reasoning": {
    "thinking": {
      "locales": {
        "en": "Thinking...",
        "zh": "思考中..."
      }
    },
    "thoughtForSeconds": {
      "locales": {
        "en": "Thought for {{duration}} seconds",
        "zh": "思考了 {{duration}} 秒"
      },
      "insert": true
    },
    "thoughtForFewSeconds": {
      "locales": {
        "en": "Thought for a few seconds",
        "zh": "思考了片刻"
      }
    }
  },
  "schedule-cron-preset-picker": {
    "daily": {
      "locales": {
        "zh": "每天",
        "en": "Daily"
      }
    },
    "weekdays": {
      "locales": {
        "zh": "工作日",
        "en": "Weekdays"
      }
    },
    "weekly": {
      "locales": {
        "zh": "每周",
        "en": "Weekly"
      }
    },
    "monthly": {
      "locales": {
        "zh": "每月",
        "en": "Monthly"
      }
    },
    "advanced": {
      "locales": {
        "zh": "高级 Cron",
        "en": "Advanced Cron"
      }
    }
  },
  "schedule-month-day-picker": {
    "placeholder": {
      "locales": {
        "zh": "选择日期",
        "en": "Select days"
      }
    },
    "search": {
      "locales": {
        "zh": "搜索日期",
        "en": "Search days"
      }
    },
    "empty": {
      "locales": {
        "zh": "没有匹配的日期",
        "en": "No matching days"
      }
    }
  },
  "schedule-weekday-picker": {
    "mon": {
      "locales": {
        "zh": "周一",
        "en": "Mon"
      }
    },
    "tue": {
      "locales": {
        "zh": "周二",
        "en": "Tue"
      }
    },
    "wed": {
      "locales": {
        "zh": "周三",
        "en": "Wed"
      }
    },
    "thu": {
      "locales": {
        "zh": "周四",
        "en": "Thu"
      }
    },
    "fri": {
      "locales": {
        "zh": "周五",
        "en": "Fri"
      }
    },
    "sat": {
      "locales": {
        "zh": "周六",
        "en": "Sat"
      }
    },
    "sun": {
      "locales": {
        "zh": "周日",
        "en": "Sun"
      }
    }
  },
  "spinner": {
    "loading": {
      "locales": {
        "en": "Loading",
        "zh": "加载中"
      }
    }
  },
  "sql-chart-result": {
    "title": {
      "locales": {
        "en": "SQL chart",
        "zh": "SQL 图表"
      }
    },
    "summary": {
      "locales": {
        "en": "{{rows}} rows · {{columns}} columns",
        "zh": "{{rows}} 行 · {{columns}} 列"
      },
      "insert": true
    },
    "chartTab": {
      "locales": {
        "en": "Chart",
        "zh": "图表"
      }
    },
    "tableTab": {
      "locales": {
        "en": "Data table",
        "zh": "数据表"
      }
    },
    "exportImage": {
      "locales": {
        "en": "Export image",
        "zh": "导出图片"
      }
    },
    "exportCsv": {
      "locales": {
        "en": "Export CSV",
        "zh": "导出 CSV"
      }
    },
    "exportExcel": {
      "locales": {
        "en": "Export Excel",
        "zh": "导出 Excel"
      }
    },
    "imageExportSuccess": {
      "locales": {
        "en": "Chart image exported",
        "zh": "图表图片导出成功"
      }
    },
    "imageExportError": {
      "locales": {
        "en": "Failed to export chart image",
        "zh": "图表图片导出失败"
      }
    },
    "dataExportSuccess": {
      "locales": {
        "en": "File exported",
        "zh": "文件导出成功"
      }
    },
    "empty": {
      "locales": {
        "en": "The query returned no rows",
        "zh": "没有符合条件的数据"
      }
    },
    "unavailable": {
      "locales": {
        "en": "The conversation information is unavailable, so this chart cannot be loaded",
        "zh": "缺少会话信息，无法加载该图表结果"
      }
    },
    "unsupportedVersion": {
      "locales": {
        "en": "This chart version is not supported. The original data table is shown instead",
        "zh": "暂不支持该图表版本，已改为显示原始数据表"
      }
    },
    "invalidSpec": {
      "locales": {
        "en": "The chart configuration is invalid. The original data table is shown instead",
        "zh": "图表配置无效，已改为显示原始数据表"
      }
    }
  },
  "sql-query-chart-view": {
    "waiting": {
      "locales": {
        "en": "The chart will load when it enters the viewport",
        "zh": "图表进入可视区域后加载"
      }
    },
    "loading": {
      "locales": {
        "en": "Loading chart data...",
        "zh": "正在加载图表数据..."
      }
    },
    "loadError": {
      "locales": {
        "en": "Failed to load chart data",
        "zh": "图表数据加载失败"
      }
    },
    "invalidData": {
      "locales": {
        "en": "The chart data is inconsistent or unsafe to draw. View the original table instead",
        "zh": "图表数据不一致或不适合安全绘制，请查看原始数据表"
      }
    },
    "renderError": {
      "locales": {
        "en": "The chart could not be rendered",
        "zh": "图表渲染失败"
      }
    },
    "retry": {
      "locales": {
        "en": "Retry",
        "zh": "重试"
      }
    },
    "showTable": {
      "locales": {
        "en": "View data table",
        "zh": "查看数据表"
      }
    },
    "nullValue": {
      "locales": {
        "en": "NULL",
        "zh": "NULL"
      }
    },
    "zeroFilledSuffix": {
      "locales": {
        "en": " (missing value shown as 0)",
        "zh": "（缺失值按 0 展示）"
      }
    },
    "ariaLabel": {
      "locales": {
        "en": "Chart: {{title}}",
        "zh": "图表：{{title}}"
      },
      "insert": true
    },
    "funnelOverallRate": {
      "locales": {
        "en": "Overall conversion",
        "zh": "总转化率"
      }
    },
    "funnelStepRate": {
      "locales": {
        "en": "Step conversion",
        "zh": "环节转化率"
      }
    },
    "boxplotMax": {
      "locales": {
        "en": "Max",
        "zh": "最大值"
      }
    },
    "boxplotQ3": {
      "locales": {
        "en": "Q3",
        "zh": "上四分位 (Q3)"
      }
    },
    "boxplotMedian": {
      "locales": {
        "en": "Median",
        "zh": "中位数"
      }
    },
    "boxplotQ1": {
      "locales": {
        "en": "Q1",
        "zh": "下四分位 (Q1)"
      }
    },
    "boxplotMin": {
      "locales": {
        "en": "Min",
        "zh": "最小值"
      }
    },
    "boxplotSampleCount": {
      "locales": {
        "en": "Samples",
        "zh": "样本数"
      }
    },
    "boxplotOutlier": {
      "locales": {
        "en": "Outlier",
        "zh": "离群点"
      }
    },
    "sankeyTotalFlow": {
      "locales": {
        "en": "Total flow",
        "zh": "节点总流量"
      }
    }
  },
  "sql-query-data-table": {
    "range": {
      "locales": {
        "en": "{{start}}–{{end}} of {{total}}",
        "zh": "第 {{start}}–{{end}} 行，共 {{total}} 行"
      },
      "insert": true
    },
    "page": {
      "locales": {
        "en": "Page {{current}} of {{total}}",
        "zh": "第 {{current}} / {{total}} 页"
      },
      "insert": true
    },
    "loading": {
      "locales": {
        "en": "Loading query result...",
        "zh": "正在加载查询结果..."
      }
    },
    "loadError": {
      "locales": {
        "en": "Failed to load query result",
        "zh": "查询结果加载失败"
      }
    },
    "retry": {
      "locales": {
        "en": "Retry",
        "zh": "重试"
      }
    },
    "empty": {
      "locales": {
        "en": "The query returned no rows",
        "zh": "查询未返回任何数据"
      }
    },
    "nullValue": {
      "locales": {
        "en": "NULL",
        "zh": "NULL"
      }
    }
  },
  "sql-query-result": {
    "title": {
      "locales": {
        "en": "Query result",
        "zh": "查询结果"
      }
    },
    "summary": {
      "locales": {
        "en": "{{rows}} saved rows · {{columns}} columns",
        "zh": "已保存 {{rows}} 行 · {{columns}} 列"
      },
      "insert": true
    },
    "empty": {
      "locales": {
        "en": "The query returned no rows",
        "zh": "查询未返回任何数据"
      }
    },
    "truncated": {
      "locales": {
        "en": "Query result truncated. Showing the first {{limit}} rows out of {{rowCount}} rows. Ask the AI to export the data file to view the complete result",
        "zh": "查询结果已截断，仅显示前 {{limit}} 行，共 {{rowCount}} 行。如果想获取全部数据，可以让大模型导出数据文件查看"
      },
      "insert": true
    },
    "unavailable": {
      "locales": {
        "en": "The conversation information is unavailable, so this result cannot be loaded",
        "zh": "缺少会话信息，无法加载该查询结果"
      }
    }
  },
  "sub-agent-block": {
    "subAgentCall": {
      "locales": {
        "en": "Sub-agent call",
        "zh": "子智能体调用"
      }
    },
    "loading": {
      "locales": {
        "en": "Loading...",
        "zh": "加载中..."
      }
    }
  },
  "subagent-conversation": {
    "waiting": {
      "locales": {
        "zh": "等待子智能体开始执行",
        "en": "Waiting for the subagent to start"
      }
    },
    "noConversation": {
      "locales": {
        "zh": "该子任务未产生对话记录",
        "en": "This task has no conversation history"
      }
    },
    "loadError": {
      "locales": {
        "zh": "子对话加载失败",
        "en": "Unable to load conversation"
      }
    },
    "retry": {
      "locales": {
        "zh": "重试",
        "en": "Retry"
      }
    }
  },
  "subagent-task-status": {
    "statuses": {
      "SUBMITTING": {
        "locales": {
          "zh": "提交中",
          "en": "Submitting"
        }
      },
      "PENDING": {
        "locales": {
          "zh": "等待执行",
          "en": "Pending"
        }
      },
      "RUNNING": {
        "locales": {
          "zh": "执行中",
          "en": "Running"
        }
      },
      "COMPLETED": {
        "locales": {
          "zh": "已完成",
          "en": "Completed"
        }
      },
      "FAILED": {
        "locales": {
          "zh": "执行失败",
          "en": "Failed"
        }
      },
      "CANCELLED": {
        "locales": {
          "zh": "已取消",
          "en": "Cancelled"
        }
      }
    },
    "cancelling": {
      "locales": {
        "zh": "正在取消",
        "en": "Cancelling"
      }
    },
    "waitingCapacity": {
      "locales": {
        "zh": "等待执行名额",
        "en": "Waiting for capacity"
      }
    }
  },
  "task-progress-panel": {
    "title": {
      "locales": {
        "en": "Task Progress",
        "zh": "任务进度"
      }
    },
    "interruptedTitle": {
      "locales": {
        "en": "Tasks Interrupted",
        "zh": "任务已中断"
      }
    },
    "completedCount": {
      "locales": {
        "en": "{{count}} / {{total}} completed",
        "zh": "已完成 {{count}} / {{total}}"
      },
      "insert": true
    },
    "pendingLabel": {
      "locales": {
        "en": "Pending",
        "zh": "待处理"
      }
    },
    "inProgressLabel": {
      "locales": {
        "en": "In progress",
        "zh": "进行中"
      }
    },
    "pausedLabel": {
      "locales": {
        "en": "Paused",
        "zh": "已暂停"
      }
    },
    "unfinishedLabel": {
      "locales": {
        "en": "Unfinished",
        "zh": "未完成"
      }
    },
    "completedLabel": {
      "locales": {
        "en": "Completed",
        "zh": "已完成"
      }
    }
  },
  "text-to-image-preview": {
    "loading": {
      "locales": {
        "en": "Loading...",
        "zh": "加载中..."
      }
    },
    "fullscreenImage": {
      "locales": {
        "en": "Fullscreen",
        "zh": "全屏查看"
      }
    },
    "downloadImage": {
      "locales": {
        "en": "Download",
        "zh": "下载图片"
      }
    },
    "imageLoadError": {
      "locales": {
        "en": "Image failed to load",
        "zh": "图片加载失败"
      }
    },
    "referenceEdit": {
      "locales": {
        "en": "Use as reference",
        "zh": "引用为参考图"
      }
    },
    "regionRepaint": {
      "locales": {
        "en": "Region repaint",
        "zh": "局部重绘"
      }
    },
    "boxGuidedEdit": {
      "locales": {
        "en": "Edit region",
        "zh": "局部修改"
      }
    }
  },
  "token-usage-details": {
    "totalTokens": {
      "locales": {
        "en": "Total tokens",
        "zh": "总 Token"
      }
    },
    "inputTokens": {
      "locales": {
        "en": "Input tokens",
        "zh": "输入 Token"
      }
    },
    "outputTokens": {
      "locales": {
        "en": "Output tokens",
        "zh": "输出 Token"
      }
    },
    "uncachedInputTokens": {
      "locales": {
        "en": "Uncached input",
        "zh": "普通输入"
      }
    },
    "cachedInputTokens": {
      "locales": {
        "en": "Cached input",
        "zh": "缓存输入"
      }
    },
    "cacheCreationInputTokens": {
      "locales": {
        "en": "Cache creation input",
        "zh": "缓存创建输入"
      }
    },
    "reasoningTokens": {
      "locales": {
        "en": "Reasoning tokens",
        "zh": "推理 Token"
      }
    },
    "cacheHitRate": {
      "locales": {
        "en": "Cache hit rate",
        "zh": "缓存命中率"
      }
    },
    "unavailable": {
      "locales": {
        "en": "-",
        "zh": "-"
      }
    },
    "compactAriaLabel": {
      "locales": {
        "en": "View token usage details",
        "zh": "查看 Token 用量详情"
      }
    }
  },
  "tool": {
    "pending": {
      "locales": {
        "en": "Pending",
        "zh": "待处理"
      }
    },
    "running": {
      "locales": {
        "en": "Running",
        "zh": "运行中"
      }
    },
    "awaitingApproval": {
      "locales": {
        "en": "Awaiting Approval",
        "zh": "等待审批"
      }
    },
    "approvalResponded": {
      "locales": {
        "en": "Approval Responded",
        "zh": "审批已响应"
      }
    },
    "success": {
      "locales": {
        "en": "Success",
        "zh": "成功"
      }
    },
    "noResult": {
      "locales": {
        "en": "No Result",
        "zh": "无结果"
      }
    },
    "error": {
      "locales": {
        "en": "Error",
        "zh": "错误"
      }
    },
    "timeout": {
      "locales": {
        "en": "Timed Out",
        "zh": "执行超时"
      }
    },
    "approvalDenied": {
      "locales": {
        "en": "Approval Denied",
        "zh": "审批拒绝"
      }
    },
    "blocked": {
      "locales": {
        "en": "Blocked",
        "zh": "已阻止"
      }
    },
    "skipped": {
      "locales": {
        "en": "Skipped",
        "zh": "已跳过"
      }
    },
    "interrupted": {
      "locales": {
        "en": "Interrupted",
        "zh": "已中断"
      }
    },
    "parameters": {
      "locales": {
        "en": "Parameters",
        "zh": "参数"
      }
    },
    "result": {
      "locales": {
        "en": "Result",
        "zh": "结果"
      }
    }
  },
  "tool-awaiting-input": {
    "singleChoice": {
      "locales": {
        "en": "Single choice",
        "zh": "单选"
      }
    },
    "multipleChoice": {
      "locales": {
        "en": "Multiple choice",
        "zh": "多选"
      }
    },
    "multiQuestionCount": {
      "locales": {
        "en": "{{count}} questions",
        "zh": "共 {{count}} 题"
      },
      "insert": true
    },
    "answered": {
      "locales": {
        "en": "Answered",
        "zh": "已回答"
      }
    },
    "answeredMulti": {
      "locales": {
        "en": "Answered {{count}} questions",
        "zh": "已回答 {{count}} 个问题"
      },
      "insert": true
    },
    "questionLabel": {
      "locales": {
        "en": "Q{{index}}",
        "zh": "问题{{index}}"
      },
      "insert": true
    },
    "customAnswerLabel": {
      "locales": {
        "en": "Custom",
        "zh": "自定义"
      }
    },
    "showDetails": {
      "locales": {
        "en": "Show details",
        "zh": "展开详情"
      }
    },
    "hideDetails": {
      "locales": {
        "en": "Hide details",
        "zh": "收起详情"
      }
    },
    "globalCustomAnswerLabel": {
      "locales": {
        "en": "Overall supplement",
        "zh": "整体补充说明"
      }
    },
    "checkingStatus": {
      "locales": {
        "en": "Checking whether this question is still active...",
        "zh": "正在确认问题状态…"
      }
    },
    "interrupted": {
      "locales": {
        "en": "Interrupted",
        "zh": "已中断"
      }
    },
    "recommended": {
      "locales": {
        "en": "Recommended",
        "zh": "推荐"
      }
    },
    "unavailable": {
      "locales": {
        "en": "This question is no longer available. Refresh the message to see its latest state",
        "zh": "该问题已无法继续回答，请刷新本轮消息查看最新状态"
      }
    },
    "statusFailed": {
      "locales": {
        "en": "The question status could not be confirmed. Submitting remains disabled",
        "zh": "无法确认问题状态，提交已保持禁用"
      }
    },
    "retryStatus": {
      "locales": {
        "en": "Check again",
        "zh": "重新确认状态"
      }
    },
    "submitFailed": {
      "locales": {
        "en": "The answer could not be submitted",
        "zh": "回答提交失败"
      }
    }
  },
  "tool-code-extension": {
    "mathFormulaTitle": {
      "locales": {
        "en": "Math formula",
        "zh": "数学公式"
      }
    },
    "mathResultTitle": {
      "locales": {
        "en": "Math result",
        "zh": "计算结果"
      }
    },
    "jsScriptTitle": {
      "locales": {
        "en": "JavaScript script",
        "zh": "JavaScript 脚本"
      }
    },
    "jsStdoutTitle": {
      "locales": {
        "en": "Console output",
        "zh": "控制台输出"
      }
    },
    "jsResultTitle": {
      "locales": {
        "en": "JavaScript result",
        "zh": "执行结果"
      }
    },
    "copyMathFormula": {
      "locales": {
        "en": "Copy math formula",
        "zh": "复制数学公式"
      }
    },
    "copyMathResult": {
      "locales": {
        "en": "Copy math result",
        "zh": "复制计算结果"
      }
    },
    "copyJsScript": {
      "locales": {
        "en": "Copy JavaScript script",
        "zh": "复制 JavaScript 脚本"
      }
    },
    "copyJsStdout": {
      "locales": {
        "en": "Copy console output",
        "zh": "复制控制台输出"
      }
    },
    "copyJsResult": {
      "locales": {
        "en": "Copy JavaScript result",
        "zh": "复制 JavaScript 执行结果"
      }
    },
    "variables": {
      "locales": {
        "en": "Variables",
        "zh": "变量赋值"
      }
    },
    "noReturnValue": {
      "locales": {
        "en": "No return value",
        "zh": "无返回值"
      }
    }
  },
  "tool-events-block": {
    "fallbackTitle": {
      "locales": {
        "en": "{{action}} {{toolName}}",
        "zh": "{{action}} {{toolName}}"
      },
      "insert": true
    },
    "lingquReadonlyQueryFallback": {
      "locales": {
        "en": "Read-only SQL query ({{rows}} rows · {{durationMs}}ms)",
        "zh": "只读 SQL 查询（返回 {{rows}} 行 · {{durationMs}}ms）"
      },
      "insert": true
    },
    "lingquSampleTableWithNameFallback": {
      "locales": {
        "en": "Table sample · {{table}} ({{rows}} rows · {{durationMs}}ms)",
        "zh": "表数据抽样 · {{table}}（{{rows}} 行 · {{durationMs}}ms）"
      },
      "insert": true
    },
    "lingquSampleTableFallback": {
      "locales": {
        "en": "Table sample ({{rows}} rows · {{durationMs}}ms)",
        "zh": "表数据抽样（{{rows}} 行 · {{durationMs}}ms）"
      },
      "insert": true
    },
    "actionDefault": {
      "locales": {
        "en": "Tool call",
        "zh": "工具调用"
      }
    },
    "actionSearch": {
      "locales": {
        "en": "Search",
        "zh": "搜索"
      }
    },
    "actionRead": {
      "locales": {
        "en": "Read",
        "zh": "读取"
      }
    },
    "actionWrite": {
      "locales": {
        "en": "Write",
        "zh": "写入"
      }
    },
    "actionUpdate": {
      "locales": {
        "en": "Update",
        "zh": "更新"
      }
    },
    "actionDelete": {
      "locales": {
        "en": "Delete",
        "zh": "删除"
      }
    },
    "actionExecute": {
      "locales": {
        "en": "Execute",
        "zh": "执行"
      }
    },
    "actionInteract": {
      "locales": {
        "en": "Interaction",
        "zh": "交互"
      }
    },
    "actionDelegate": {
      "locales": {
        "en": "Delegate",
        "zh": "委托"
      }
    },
    "pending": {
      "locales": {
        "en": "Pending",
        "zh": "等待执行"
      }
    },
    "running": {
      "locales": {
        "en": "Running",
        "zh": "执行中"
      }
    },
    "awaitingApproval": {
      "locales": {
        "en": "Awaiting approval",
        "zh": "等待审批"
      }
    },
    "approvalResponded": {
      "locales": {
        "en": "Approval responded",
        "zh": "已响应审批"
      }
    },
    "success": {
      "locales": {
        "en": "Completed",
        "zh": "已完成"
      }
    },
    "noResult": {
      "locales": {
        "en": "No result",
        "zh": "无结果"
      }
    },
    "error": {
      "locales": {
        "en": "Failed",
        "zh": "执行失败"
      }
    },
    "timeout": {
      "locales": {
        "en": "Timed out",
        "zh": "执行超时"
      }
    },
    "approvalDenied": {
      "locales": {
        "en": "Approval denied",
        "zh": "审批已拒绝"
      }
    },
    "blocked": {
      "locales": {
        "en": "Blocked",
        "zh": "已阻止"
      }
    },
    "skipped": {
      "locales": {
        "en": "Skipped",
        "zh": "已跳过"
      }
    },
    "interrupted": {
      "locales": {
        "en": "Interrupted",
        "zh": "已中断"
      }
    },
    "historicalAnswer": {
      "locales": {
        "en": "Recorded answer",
        "zh": "历史回答"
      }
    },
    "selectedOptions": {
      "locales": {
        "en": "Selected options",
        "zh": "已选择"
      }
    },
    "noSelectedOptions": {
      "locales": {
        "en": "No option selected",
        "zh": "未选择选项"
      }
    },
    "customAnswer": {
      "locales": {
        "en": "Additional answer",
        "zh": "补充回答"
      }
    },
    "unsupportedPreview": {
      "locales": {
        "en": "A dedicated preview is not supported for this tool result",
        "zh": "此工具结果暂不支持专用预览"
      }
    }
  },
  "turn-execution-stats": {
    "roundSteps": {
      "locales": {
        "zh": "{{rounds}}次{{steps}}步",
        "en": "{{rounds}} calls, {{steps}} steps"
      },
      "insert": true
    },
    "completedAt": {
      "locales": {
        "zh": "完成于 {{time}}",
        "en": "Completed at {{time}}"
      },
      "insert": true
    }
  },
  "use-agent-goal": {
    "submitting": {
      "locales": {
        "zh": "目标操作正在提交",
        "en": "A goal operation is being submitted"
      }
    },
    "unavailable": {
      "locales": {
        "zh": "目标操作不可用",
        "en": "Goal operations are unavailable"
      }
    },
    "switched": {
      "locales": {
        "zh": "会话已切换，请重新设置目标",
        "en": "Conversation changed; set the goal again"
      }
    },
    "notReady": {
      "locales": {
        "zh": "目标状态尚未就绪",
        "en": "Goal state is not ready"
      }
    },
    "missing": {
      "locales": {
        "zh": "会话不存在",
        "en": "Conversation is unavailable"
      }
    }
  },
  "use-chat": {
    "initConversationError": {
      "locales": {
        "en": "Failed to initialize conversation history",
        "zh": "初始化对话历史记录发生异常！"
      }
    },
    "waitForResponse": {
      "locales": {
        "en": "Please wait for the previous response to complete",
        "zh": "请等待上条信息响应完成"
      }
    },
    "executionRecovering": {
      "locales": {
        "en": "The previous execution host restarted. Recovering automatically — please wait a few seconds.",
        "zh": "上次执行节点已重启，系统正在自动恢复会话状态，请稍候几秒。"
      }
    }
  },
  "use-chat-stop": {
    "stopFailed": {
      "locales": {
        "zh": "停止请求失败",
        "en": "Failed to request stop"
      }
    },
    "stopRetryHint": {
      "locales": {
        "zh": "请刷新确认执行状态后重试",
        "en": "Refresh the execution status before retrying"
      }
    },
    "stopUnconfirmed": {
      "locales": {
        "zh": "停止已提交，暂未确认执行结束，可刷新或重试",
        "en": "Stop requested, but completion is not confirmed; refresh or retry"
      }
    }
  },
  "use-check-prompt-variables": {
    "requiredField": {
      "locales": {
        "en": "{{field}} is required",
        "zh": "{{field}}必填"
      },
      "insert": true
    }
  },
  "user-message-attachment-list": {
    "attachmentsLabel": {
      "locales": {
        "en": "Attachments",
        "zh": "附件"
      }
    },
    "viewAll": {
      "locales": {
        "en": "View all",
        "zh": "查看全部"
      }
    },
    "viewAllCount": {
      "locales": {
        "en": "View all attachments ({{count}})",
        "zh": "查看全部附件（{{count}}）"
      },
      "insert": true
    }
  },
  "user-message-attachments": {
    "loading": {
      "locales": {
        "en": "Loading...",
        "zh": "加载中..."
      }
    },
    "imageLoadError": {
      "locales": {
        "en": "Failed to load image",
        "zh": "图片加载失败"
      }
    },
    "downloadImage": {
      "locales": {
        "en": "Download image",
        "zh": "下载图片"
      }
    },
    "imagePreviewTitle": {
      "locales": {
        "en": "Image Preview",
        "zh": "图片预览"
      }
    },
    "editImage": {
      "locales": {
        "en": "Edit region",
        "zh": "局部修改"
      }
    },
    "regionRepaint": {
      "locales": {
        "en": "Region repaint",
        "zh": "局部重绘"
      }
    },
    "referenceEdit": {
      "locales": {
        "en": "Use as reference",
        "zh": "引用为参考图"
      }
    }
  },
  "user-message-context-rail": {
    "railLabel": {
      "locales": {
        "zh": "本轮上下文要素",
        "en": "Turn context items"
      }
    },
    "modeGroupLabel": {
      "locales": {
        "zh": "模式",
        "en": "Mode"
      }
    },
    "skillsGroupLabel": {
      "locales": {
        "zh": "本轮技能",
        "en": "Turn skills"
      }
    },
    "referencesGroupLabel": {
      "locales": {
        "zh": "引用会话",
        "en": "Referenced conversations"
      }
    },
    "planModeLabel": {
      "locales": {
        "zh": "计划",
        "en": "Plan"
      }
    },
    "goalModeLabel": {
      "locales": {
        "zh": "目标",
        "en": "Goal"
      }
    },
    "planFirstHint": {
      "locales": {
        "zh": "该技能会先给出规划，经你批准后再执行",
        "en": "This skill creates a plan for your approval before executing"
      }
    },
    "morePrefix": {
      "locales": {
        "zh": "另有",
        "en": "And"
      }
    },
    "moreModeCount": {
      "locales": {
        "zh": "{{count}} 个模式",
        "en": "{{count}} mode"
      },
      "insert": true
    },
    "moreSkillCount": {
      "locales": {
        "zh": "{{count}} 个技能",
        "en": "{{count}} skills"
      },
      "insert": true
    },
    "moreReferenceCount": {
      "locales": {
        "zh": "{{count}} 个引用会话",
        "en": "{{count}} referenced conversations"
      },
      "insert": true
    },
    "listSeparator": {
      "locales": {
        "zh": "、",
        "en": ", "
      }
    }
  },
  "user-message-image-intents": {
    "repaintSelected": {
      "locales": {
        "zh": "局部修改",
        "en": "Edit region"
      }
    },
    "lockSelected": {
      "locales": {
        "zh": "区域锁定",
        "en": "Lock region"
      }
    },
    "referenceEdit": {
      "locales": {
        "zh": "参考图",
        "en": "Reference"
      }
    },
    "groupLabel": {
      "locales": {
        "zh": "图片编辑意图",
        "en": "Image edit intents"
      }
    },
    "previewImage": {
      "locales": {
        "zh": "查看原图",
        "en": "View image"
      }
    },
    "previewMaskedImage": {
      "locales": {
        "zh": "查看蒙版预览",
        "en": "View masked preview"
      }
    }
  },
  "user-message-references": {
    "referencesLabel": {
      "locales": {
        "en": "Referenced conversations",
        "zh": "引用会话"
      }
    }
  },
  "web-preview": {
    "enterUrl": {
      "locales": {
        "en": "Enter URL...",
        "zh": "输入 URL..."
      }
    },
    "preview": {
      "locales": {
        "en": "Preview",
        "zh": "预览"
      }
    },
    "console": {
      "locales": {
        "en": "Console",
        "zh": "控制台"
      }
    },
    "warningCount": {
      "locales": {
        "en": "Warnings",
        "zh": "警告"
      }
    },
    "errorCount": {
      "locales": {
        "en": "Errors",
        "zh": "错误"
      }
    },
    "aiFixConsoleErrors": {
      "locales": {
        "en": "Fix console errors with AI",
        "zh": "使用 AI 修复控制台错误"
      }
    },
    "noConsoleOutput": {
      "locales": {
        "en": "No console output",
        "zh": "无控制台输出"
      }
    }
  },
  "workspace-artifact-list": {
    "reloadPreview": {
      "locales": {
        "en": "Reload preview",
        "zh": "刷新预览"
      }
    },
    "openInNewTab": {
      "locales": {
        "en": "Open in new tab",
        "zh": "在新标签页打开"
      }
    },
    "goBack": {
      "locales": {
        "en": "Go back",
        "zh": "后退"
      }
    },
    "goForward": {
      "locales": {
        "en": "Go forward",
        "zh": "前进"
      }
    },
    "maximize": {
      "locales": {
        "en": "Maximize",
        "zh": "全屏"
      }
    },
    "restorePreview": {
      "locales": {
        "en": "Exit fullscreen",
        "zh": "退出全屏"
      }
    },
    "previewBridgeConnected": {
      "locales": {
        "en": "Preview bridge connected",
        "zh": "预览桥接已连接"
      }
    },
    "networkRequestFailed": {
      "locales": {
        "en": "Failed",
        "zh": "失败"
      }
    },
    "aiFixPromptInstruction": {
      "locales": {
        "en": "Locate and fix the issues shown in the following HTML preview console logs. Modify the relevant code directly instead of only explaining the cause, then briefly summarize the changes",
        "zh": "请根据以下 HTML 页面预览控制台日志定位并修复问题。请直接修改相关代码，不要只解释原因，并在完成后简要说明改动"
      }
    },
    "aiFixPromptPage": {
      "locales": {
        "en": "Preview page",
        "zh": "预览页面"
      }
    },
    "aiFixPromptLogs": {
      "locales": {
        "en": "Console logs",
        "zh": "控制台日志"
      }
    },
    "errorLogLevel": {
      "locales": {
        "en": "ERROR",
        "zh": "错误"
      }
    },
    "warningLogLevel": {
      "locales": {
        "en": "WARNING",
        "zh": "警告"
      }
    }
  },
  "workspace-collaboration-detail": {
    "title": {
      "locales": {
        "zh": "协作子智能体",
        "en": "Collaboration agent"
      }
    },
    "agentId": {
      "locales": {
        "zh": "会话 ID",
        "en": "Agent ID"
      }
    },
    "lifecycle": {
      "locales": {
        "zh": "生命周期",
        "en": "Lifecycle"
      }
    },
    "execution": {
      "locales": {
        "zh": "执行状态",
        "en": "Execution state"
      }
    },
    "queued": {
      "locales": {
        "zh": "排队消息",
        "en": "Queued messages"
      }
    },
    "latestRun": {
      "locales": {
        "zh": "最近运行",
        "en": "Latest run"
      }
    },
    "updated": {
      "locales": {
        "zh": "更新时间",
        "en": "Updated"
      }
    },
    "description": {
      "locales": {
        "zh": "只读会话历史，不提供中断、恢复或关闭操作",
        "en": "Read-only conversation history; interrupt, resume, and close are unavailable"
      }
    },
    "historyLoading": {
      "locales": {
        "zh": "正在加载协作子会话历史",
        "en": "Loading collaboration history"
      }
    },
    "historyEmpty": {
      "locales": {
        "zh": "该协作子会话暂无消息",
        "en": "No messages in this collaboration agent yet"
      }
    },
    "historyError": {
      "locales": {
        "zh": "协作子会话历史加载失败",
        "en": "Unable to load collaboration history"
      }
    },
    "historyRetry": {
      "locales": {
        "zh": "重试",
        "en": "Retry"
      }
    },
    "unavailable": {
      "locales": {
        "zh": "协作子已不在当前列表中",
        "en": "Collaboration agent is no longer in the list"
      }
    }
  },
  "workspace-content-tabs": {
    "home": {
      "locales": {
        "zh": "开始",
        "en": "Start"
      }
    },
    "tabsLabel": {
      "locales": {
        "zh": "工作区标签页",
        "en": "Workspace tabs"
      }
    },
    "closeTab": {
      "locales": {
        "zh": "关闭 {{title}}",
        "en": "Close {{title}}"
      },
      "insert": true
    },
    "historyVersions": {
      "locales": {
        "zh": "历史版本",
        "en": "Version history"
      }
    },
    "newVersion": {
      "locales": {
        "zh": "有新版本",
        "en": "New version"
      }
    },
    "close": {
      "locales": {
        "zh": "关闭",
        "en": "Close"
      }
    },
    "closeOthers": {
      "locales": {
        "zh": "关闭其他标签页",
        "en": "Close other tabs"
      }
    },
    "closeTabsToRight": {
      "locales": {
        "zh": "关闭右侧标签页",
        "en": "Close tabs to the right"
      }
    },
    "closeWorkspace": {
      "locales": {
        "zh": "收起工作区",
        "en": "Hide workspace"
      }
    },
    "file": {
      "locales": {
        "zh": "文件预览",
        "en": "File preview"
      }
    },
    "planPreview": {
      "locales": {
        "zh": "执行计划",
        "en": "Execution Plan"
      }
    },
    "taskUnavailable": {
      "locales": {
        "zh": "此子智能体任务已不可用",
        "en": "This subagent task is unavailable"
      }
    },
    "artifactUnavailable": {
      "locales": {
        "zh": "此制品已不可用",
        "en": "This artifact is unavailable"
      }
    },
    "currentVersion": {
      "locales": {
        "zh": "当前版本",
        "en": "Current version"
      }
    },
    "historicalVersion": {
      "locales": {
        "zh": "历史版本",
        "en": "Historical version"
      }
    },
    "noFiles": {
      "locales": {
        "en": "No workspace items yet",
        "zh": "工作区暂无内容"
      }
    },
    "loading": {
      "locales": {
        "en": "Loading...",
        "zh": "加载中..."
      }
    },
    "loadError": {
      "locales": {
        "en": "Failed to load workspace files",
        "zh": "工作区文件加载失败"
      }
    },
    "retry": {
      "locales": {
        "en": "Retry",
        "zh": "重试"
      }
    },
    "fileArtifacts": {
      "locales": {
        "en": "Files",
        "zh": "文件"
      }
    },
    "nonFileArtifacts": {
      "locales": {
        "en": "Other artifacts",
        "zh": "其他制品"
      }
    },
    "htmlPage": {
      "locales": {
        "en": "HTML page",
        "zh": "HTML 页面"
      }
    },
    "refreshFiles": {
      "locales": {
        "zh": "刷新工作区文件",
        "en": "Refresh workspace files"
      }
    },
    "refreshPreview": {
      "locales": {
        "zh": "刷新预览",
        "en": "Refresh preview"
      }
    },
    "download": {
      "locales": {
        "zh": "下载",
        "en": "Download"
      }
    },
    "downloadError": {
      "locales": {
        "zh": "下载失败",
        "en": "Download failed"
      }
    },
    "artifacts": {
      "locales": {
        "zh": "工作区制品",
        "en": "Artifacts"
      }
    },
    "subagents": {
      "locales": {
        "zh": "子智能体列表",
        "en": "Subagents"
      }
    },
    "goalHistory": {
      "locales": {
        "zh": "目标历史",
        "en": "Goal history"
      }
    },
    "schedules": {
      "locales": {
        "zh": "定时调度",
        "en": "Scheduled tasks"
      }
    }
  },
  "workspace-conversation-schedules": {
    "title": {
      "locales": {
        "zh": "定时调度",
        "en": "Scheduled tasks"
      }
    },
    "counts": {
      "locales": {
        "zh": "{{enabled}} 个激活 · {{paused}} 个暂停",
        "en": "{{enabled}} active · {{paused}} paused"
      },
      "insert": true
    },
    "refresh": {
      "locales": {
        "zh": "刷新定时调度",
        "en": "Refresh scheduled tasks"
      }
    },
    "showTerminal": {
      "locales": {
        "zh": "显示已结束",
        "en": "Show finished"
      }
    },
    "loadError": {
      "locales": {
        "zh": "定时调度加载失败",
        "en": "Failed to load scheduled tasks"
      }
    },
    "retry": {
      "locales": {
        "zh": "重试",
        "en": "Retry"
      }
    },
    "empty": {
      "locales": {
        "zh": "当前会话没有等待中的定时调度",
        "en": "No scheduled tasks"
      }
    },
    "emptyTerminal": {
      "locales": {
        "zh": "没有历史定时调度",
        "en": "No finished schedules"
      }
    },
    "emptyDescription": {
      "locales": {
        "zh": "在对话中让助手登记提醒即可",
        "en": "Ask the assistant in the conversation to schedule a reminder"
      }
    },
    "loadMore": {
      "locales": {
        "zh": "加载更多",
        "en": "Load more"
      }
    },
    "statusEnabled": {
      "locales": {
        "zh": "已启用",
        "en": "Enabled"
      }
    },
    "statusPaused": {
      "locales": {
        "zh": "已暂停",
        "en": "Paused"
      }
    },
    "statusCompleted": {
      "locales": {
        "zh": "已完成",
        "en": "Completed"
      }
    },
    "statusCancelled": {
      "locales": {
        "zh": "已取消",
        "en": "Cancelled"
      }
    },
    "statusMissed": {
      "locales": {
        "zh": "已错过",
        "en": "Missed"
      }
    },
    "onceLabel": {
      "locales": {
        "zh": "触发时间",
        "en": "Runs at"
      }
    },
    "cronLabel": {
      "locales": {
        "zh": "周期",
        "en": "Cron"
      }
    },
    "zoneLabel": {
      "locales": {
        "zh": "时区 {{zone}}",
        "en": "Time zone {{zone}}"
      },
      "insert": true
    },
    "nextFireLabel": {
      "locales": {
        "zh": "下次触发 {{time}}",
        "en": "Next run {{time}}"
      },
      "insert": true
    },
    "lastFireLabel": {
      "locales": {
        "zh": "最近触发 {{time}}",
        "en": "Last run {{time}}"
      },
      "insert": true
    },
    "missedLabel": {
      "locales": {
        "zh": "错过时刻 {{time}}",
        "en": "Missed at {{time}}"
      },
      "insert": true
    },
    "lastFireStatus": {
      "locales": {
        "zh": "最近触发状态：{{status}}",
        "en": "Last run: {{status}}"
      },
      "insert": true
    },
    "pause": {
      "locales": {
        "zh": "暂停",
        "en": "Pause"
      }
    },
    "resume": {
      "locales": {
        "zh": "恢复",
        "en": "Resume"
      }
    },
    "edit": {
      "locales": {
        "zh": "编辑",
        "en": "Edit"
      }
    },
    "cancel": {
      "locales": {
        "zh": "取消",
        "en": "Cancel"
      }
    },
    "fires": {
      "locales": {
        "zh": "触发历史",
        "en": "Run history"
      }
    },
    "firesEmpty": {
      "locales": {
        "zh": "暂无触发记录",
        "en": "No runs yet"
      }
    },
    "firesLoadError": {
      "locales": {
        "zh": "触发历史加载失败",
        "en": "Failed to load run history"
      }
    },
    "firePending": {
      "locales": {
        "zh": "等待送达",
        "en": "Pending"
      }
    },
    "fireDelivered": {
      "locales": {
        "zh": "已送达",
        "en": "Delivered"
      }
    },
    "fireMissed": {
      "locales": {
        "zh": "已错过",
        "en": "Missed"
      }
    },
    "fireFailed": {
      "locales": {
        "zh": "失败",
        "en": "Failed"
      }
    },
    "fireCancelled": {
      "locales": {
        "zh": "已撤销",
        "en": "Cancelled"
      }
    },
    "fireCatchUp": {
      "locales": {
        "zh": "补发",
        "en": "Catch-up"
      }
    },
    "fireLate": {
      "locales": {
        "zh": "延迟 {{minutes}} 分钟",
        "en": "{{minutes}} min late"
      },
      "insert": true
    },
    "wakePrompt": {
      "locales": {
        "zh": "提示注入",
        "en": "Prompt reminder"
      }
    },
    "wakeInContext": {
      "locales": {
        "zh": "在途插入",
        "en": "In-context"
      }
    },
    "wakeStandalone": {
      "locales": {
        "zh": "独立轮次",
        "en": "Standalone turn"
      }
    },
    "wakeInitial": {
      "locales": {
        "zh": "首选",
        "en": "Initial"
      }
    },
    "wakeFallback": {
      "locales": {
        "zh": "升级",
        "en": "Fallback"
      }
    },
    "cancelTitle": {
      "locales": {
        "zh": "取消定时调度",
        "en": "Cancel scheduled task"
      }
    },
    "cancelDescription": {
      "locales": {
        "zh": "取消后不再唤醒当前会话：{{title}}",
        "en": "This schedule will stop waking the conversation: {{title}}"
      },
      "insert": true
    },
    "cancelBack": {
      "locales": {
        "zh": "返回",
        "en": "Back"
      }
    },
    "cancelConfirm": {
      "locales": {
        "zh": "确认取消",
        "en": "Cancel schedule"
      }
    },
    "cancelSuccess": {
      "locales": {
        "zh": "已取消定时提醒 · {{title}}",
        "en": "Scheduled reminder cancelled · {{title}}"
      },
      "insert": true
    },
    "actionFailed": {
      "locales": {
        "zh": "操作失败，请重试",
        "en": "Action failed, try again"
      }
    }
  },
  "workspace-file-history-sheet": {
    "title": {
      "locales": {
        "zh": "历史版本",
        "en": "Version history"
      }
    },
    "description": {
      "locales": {
        "zh": "查看该文件每次提交的版本记录",
        "en": "Versions committed for this file"
      }
    },
    "fileName": {
      "locales": {
        "zh": "文件",
        "en": "File"
      }
    },
    "empty": {
      "locales": {
        "zh": "暂无历史版本",
        "en": "No version history yet"
      }
    },
    "emptyDescription": {
      "locales": {
        "zh": "该文件可能是用户上传附件，或尚未产生新的提交版本",
        "en": "This file may be an uploaded attachment or has no committed revisions yet"
      }
    },
    "loadError": {
      "locales": {
        "zh": "历史版本加载失败",
        "en": "Failed to load version history"
      }
    },
    "retry": {
      "locales": {
        "zh": "重试",
        "en": "Retry"
      }
    },
    "loadMore": {
      "locales": {
        "zh": "加载更多",
        "en": "Load more"
      }
    },
    "back": {
      "locales": {
        "zh": "返回列表",
        "en": "Back to list"
      }
    },
    "deleted": {
      "locales": {
        "zh": "已删除",
        "en": "Deleted"
      }
    },
    "create": {
      "locales": {
        "zh": "创建",
        "en": "Created"
      }
    },
    "update": {
      "locales": {
        "zh": "更新",
        "en": "Updated"
      }
    },
    "delete": {
      "locales": {
        "zh": "删除",
        "en": "Deleted"
      }
    },
    "reactivate": {
      "locales": {
        "zh": "重新创建",
        "en": "Reactivated"
      }
    },
    "versionLabel": {
      "locales": {
        "zh": "工作区第 {{version}} 次提交",
        "en": "Workspace commit #{{version}}"
      },
      "insert": true
    },
    "sourceMessage": {
      "locales": {
        "zh": "来源消息",
        "en": "Source message"
      }
    },
    "historyVersion": {
      "locales": {
        "zh": "历史版本",
        "en": "Historical version"
      }
    }
  },
  "workspace-plan-preview": {
    "planTitle": {
      "locales": {
        "en": "Execution Plan",
        "zh": "执行计划"
      }
    },
    "versionBadge": {
      "locales": {
        "en": "v{{version}}",
        "zh": "v{{version}}"
      },
      "insert": true
    },
    "copyPlan": {
      "locales": {
        "en": "Copy plan",
        "zh": "复制计划"
      }
    },
    "copiedPlan": {
      "locales": {
        "en": "Plan copied",
        "zh": "已复制计划内容"
      }
    },
    "copyPlanFailed": {
      "locales": {
        "en": "Copy failed",
        "zh": "复制失败"
      }
    },
    "loadingPlan": {
      "locales": {
        "en": "Loading plan...",
        "zh": "加载计划中..."
      }
    },
    "planLoadError": {
      "locales": {
        "en": "Failed to load plan",
        "zh": "计划加载失败"
      }
    },
    "retryLoad": {
      "locales": {
        "en": "Retry",
        "zh": "重试"
      }
    },
    "noContent": {
      "locales": {
        "en": "No plan content",
        "zh": "暂无计划内容"
      }
    },
    "unavailable": {
      "locales": {
        "en": "This plan snapshot is unavailable",
        "zh": "此计划快照暂不可用"
      }
    },
    "approve": {
      "locales": {
        "en": "Approve & start",
        "zh": "批准并开始执行"
      }
    },
    "approveWithNote": {
      "locales": {
        "en": "Approve with note",
        "zh": "附带说明批准执行"
      }
    },
    "addNote": {
      "locales": {
        "en": "Add note",
        "zh": "填写说明"
      }
    },
    "submitChanges": {
      "locales": {
        "en": "Send revision feedback",
        "zh": "提交修改意见"
      }
    },
    "cancel": {
      "locales": {
        "en": "Cancel",
        "zh": "取消"
      }
    },
    "feedbackPlaceholder": {
      "locales": {
        "en": "Type an execution note (Approve with note) or revision feedback (Send feedback)...",
        "zh": "输入补充微调说明（附带说明批准）或修改意见（提交修改意见）..."
      }
    },
    "returnToModify": {
      "locales": {
        "en": "Request changes",
        "zh": "退回修改"
      }
    },
    "submitting": {
      "locales": {
        "en": "Submitting...",
        "zh": "提交中..."
      }
    },
    "awaitingApproval": {
      "locales": {
        "en": "Awaiting approval",
        "zh": "待审批"
      }
    },
    "approvalSubmitted": {
      "locales": {
        "en": "Response submitted",
        "zh": "已提交审批"
      }
    },
    "approved": {
      "locales": {
        "en": "Approved",
        "zh": "已批准"
      }
    },
    "approvedSummary": {
      "locales": {
        "en": "Approved — execution resumed",
        "zh": "已批准执行"
      }
    },
    "rejected": {
      "locales": {
        "en": "Revision requested",
        "zh": "已退回修改"
      }
    },
    "rejectedSummary": {
      "locales": {
        "en": "Sent back for revision",
        "zh": "已退回修改"
      }
    },
    "skipped": {
      "locales": {
        "en": "Interrupted",
        "zh": "已中断"
      }
    },
    "timeout": {
      "locales": {
        "en": "Approval timed out",
        "zh": "审批已超时"
      }
    },
    "timeoutHint": {
      "locales": {
        "en": "This plan approval timed out. Send a message to generate a new plan.",
        "zh": "审批已超时，请发送消息重新生成计划。"
      }
    },
    "disconnectedRecoveryHint": {
      "locales": {
        "en": "The connection was interrupted. You can still approve to continue or request changes.",
        "zh": "执行连接已中断，可在此继续批准执行或提出修改意见。"
      }
    },
    "timeoutRecoveryHint": {
      "locales": {
        "en": "Approval timed out. You can still approve to continue or request changes.",
        "zh": "计划审批已超时，可在此继续批准执行或提出修改意见。"
      }
    },
    "resumeApprove": {
      "locales": {
        "en": "Approve & continue",
        "zh": "批准并继续执行"
      }
    },
    "resumeApproveWithNote": {
      "locales": {
        "en": "Approve with note & continue",
        "zh": "附带说明批准并继续"
      }
    },
    "resumeRequestChanges": {
      "locales": {
        "en": "Request changes",
        "zh": "提出修改意见"
      }
    },
    "remaining": {
      "locales": {
        "en": "{{duration}} remaining",
        "zh": "剩余 {{duration}}"
      },
      "insert": true
    }
  },
  "workspace-sheet-panel": {
    "title": {
      "locales": {
        "zh": "工作区",
        "en": "Workspace"
      }
    },
    "description": {
      "locales": {
        "zh": "浏览会话制品、子智能体与目标历史",
        "en": "Browse conversation artifacts, subagents and goal history"
      }
    }
  },
  "workspace-start": {
    "artifacts": {
      "locales": {
        "zh": "工作区制品",
        "en": "Workspace artifacts"
      }
    },
    "artifactsDescription": {
      "locales": {
        "zh": "浏览文件与页面，打开制品预览",
        "en": "Browse files and pages, and open artifact previews"
      }
    },
    "subagents": {
      "locales": {
        "zh": "子智能体列表",
        "en": "Subagents"
      }
    },
    "subagentsDescription": {
      "locales": {
        "zh": "查看子智能体的执行进度与结果",
        "en": "View subagent progress and results"
      }
    },
    "goalHistory": {
      "locales": {
        "zh": "目标历史",
        "en": "Goal history"
      }
    },
    "goalHistoryDescription": {
      "locales": {
        "zh": "查看当前会话的目标记录",
        "en": "View goal records for this conversation"
      }
    },
    "schedules": {
      "locales": {
        "zh": "定时调度",
        "en": "Scheduled tasks"
      }
    },
    "schedulesDescription": {
      "locales": {
        "zh": "查看当前会话的定时调度，可暂停、恢复、编辑或取消",
        "en": "View this conversation's scheduled tasks, and pause, resume, edit, or cancel them"
      }
    }
  },
  "workspace-subagent-detail": {
    "cancel": {
      "locales": {
        "zh": "取消任务",
        "en": "Cancel task"
      }
    },
    "cancelRequested": {
      "locales": {
        "zh": "取消请求已提交",
        "en": "Cancellation requested"
      }
    },
    "cancelled": {
      "locales": {
        "zh": "子任务已取消",
        "en": "Subagent cancelled"
      }
    },
    "cancelError": {
      "locales": {
        "zh": "取消子任务失败",
        "en": "Unable to cancel subagent"
      }
    },
    "denied": {
      "locales": {
        "zh": "当前会话仅供查看",
        "en": "This conversation is read-only"
      }
    }
  },
  "workspace-subagents": {
    "title": {
      "locales": {
        "zh": "子智能体列表",
        "en": "Subagents"
      }
    },
    "loading": {
      "locales": {
        "zh": "正在加载子任务",
        "en": "Loading subagents"
      }
    },
    "empty": {
      "locales": {
        "zh": "当前会话暂无子任务",
        "en": "No subagents in this conversation"
      }
    },
    "loadError": {
      "locales": {
        "zh": "子任务状态同步失败",
        "en": "Unable to synchronize subagents"
      }
    },
    "retry": {
      "locales": {
        "zh": "重试",
        "en": "Retry"
      }
    },
    "tasks": {
      "locales": {
        "zh": "一次性子任务",
        "en": "One-shot subagents"
      }
    },
    "collaboration": {
      "locales": {
        "zh": "协作子智能体",
        "en": "Collaboration agents"
      }
    },
    "collaborationOpen": {
      "locales": {
        "zh": "开放",
        "en": "Open"
      }
    },
    "collaborationClosing": {
      "locales": {
        "zh": "关闭中",
        "en": "Closing"
      }
    },
    "collaborationClosed": {
      "locales": {
        "zh": "已关闭",
        "en": "Closed"
      }
    },
    "queued": {
      "locales": {
        "zh": "{{count}} 条排队",
        "en": "{{count}} queued"
      },
      "insert": true
    },
    "latestRun": {
      "locales": {
        "zh": "最近运行",
        "en": "Latest run"
      }
    },
    "general": {
      "locales": {
        "zh": "通用子智能体",
        "en": "General purpose"
      }
    },
    "fork": {
      "locales": {
        "zh": "上下文延续",
        "en": "Forked context"
      }
    },
    "open": {
      "locales": {
        "zh": "查看子对话",
        "en": "View conversation"
      }
    },
    "refresh": {
      "locales": {
        "zh": "刷新子任务",
        "en": "Refresh subagents"
      }
    }
  }
} as const;
