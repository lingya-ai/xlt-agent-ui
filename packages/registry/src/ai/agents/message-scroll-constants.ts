/**
 * 聊天消息滚动的共用阈值与时间常量
 *
 * 这些值同时被虚拟列表、锚点恢复与底部判定使用，集中在一处避免各模块
 * 各自定义同类常量后语义漂移（例如把「贴底吸附容差」误用为「是否在底部」）。
 */

/**
 * 贴底跟随的保持容差，交给虚拟器 `scrollEndThreshold` 使用。
 *
 * 语义是「离底部多近时追加内容仍然钉底」，**不是**「是否显示回底按钮」的判定值；
 * 后者见 {@link AT_BOTTOM_EPSILON}。两者分离后，12~70px 之间仍然由库保持贴底，
 * 但界面会如实显示回底入口。
 */
export const STICK_TO_BOTTOM_THRESHOLD = 70;

/**
 * 判定「真正在底部」的像素误差，只用于回底按钮。
 *
 * 与 {@link STICK_TO_BOTTOM_THRESHOLD} 分离：库在 70px 内仍会钉底，
 * 而用户此时其实已离开底部，共用一个值会让回底按钮永远不出现。
 */
export const AT_BOTTOM_EPSILON = 12;

/**
 * 判定「离开底部」的像素误差。
 *
 * 与 {@link AT_BOTTOM_EPSILON} 组成滞回：贴底后要超过 40px 才算离开，避免在阈值
 * 附近来回抖动。流式输出时内容每帧增长，虚拟器的 `followOnAppend` 又会把位置拉回
 * 底部，单阈值会让「回到底部」按钮逐帧闪现。
 */
export const AT_BOTTOM_LEAVE_EPSILON = 40;

/**
 * 底部状态提交前的稳定时长。
 *
 * 流式输出期间距底距离会在 0 与几十像素之间来回跳，直接 setState 会逐帧切换。
 * 只有目标状态稳定这么久才提交。
 */
export const AT_BOTTOM_SETTLE_MS = 160;

/** 首个可见行索引小于等于该值时触发加载更早消息。 */
export const LOAD_OLDER_THRESHOLD = 2;

/** 上一次分页后的冷却时间，避免一次上滚连续触发多页。 */
export const LOAD_OLDER_COOLDOWN_MS = 250;

/**
 * 未测量行的初始估算高度。
 *
 * settle 之后会被实测中位数覆盖（模块级记忆，见 `message-scroll-estimate.ts`）。
 * 注意该值应逼近「该行 settle 后的高度」（一条正常回答），而不是占位骨架的高度。
 */
export const ESTIMATED_MESSAGE_HEIGHT = 240;

/** 连续多少帧列表总高不变，视为测量已稳定（用于写入估算初值）。 */
export const SETTLE_STABLE_FRAMES = 2;

/** 内容尺寸停止变化后等待多久做一次「贴底对齐」，避免测量收敛留下缺口。 */
export const SETTLE_QUIET_MS = 300;

/** 贴底对齐后的最大重试帧数：内容可能连续回流，需要几帧内收敛。 */
export const PIN_RETRY_FRAMES = 3;

/**
 * 贴底收敛链的最长占用时间。
 *
 * 收敛链本身受 {@link PIN_RETRY_FRAMES} 限制，但它靠 rAF 推进：标签被遮挡、
 * 最小化或页面切到后台时 rAF 会停摆，链会一直挂着。这里给出硬超时，
 * 保证「单飞锁」不会把后续所有贴底请求永久挡在门外。
 */
export const PIN_LOCK_TIMEOUT_MS = 400;

/**
 * 外部移动纠正的最大连续重试次数。
 *
 * 尾随重试用来兜住「连续打字」这类紧凑节奏，但必须有上限：
 * 否则内容每次都在长高时，纠正会以 `PIN_CORRECTION_INTERVAL_MS` 的节奏无限续期。
 */
export const PIN_MAX_RETRIES = 2;

/**
 * 列表容器允许的最大像素高度。
 *
 * 虚拟器一旦把估算/实测差额算成 `Infinity` 或 `NaN`，容器高度会写到极大值，
 * 浏览器要为这个尺寸分配图层并做布局，直接把主线程拖死。这里做一次上限收敛。
 */
export const MAX_LIST_HEIGHT_PX = 3_000_000;

/**
 * 判定「用户手势」的时间窗。
 *
 * 浏览器在内容/焦点变化时可能自行改写 scrollTop（不经过 JS 写入 API），
 * 手势窗口内的位移视为用户意图，窗口外的位移视为需要纠正的外部移动。
 */
export const USER_GESTURE_WINDOW_MS = 600;

/** 外部位移纠正的最小间隔，防止与浏览器的自适应滚动互相拉扯。 */
export const PIN_CORRECTION_INTERVAL_MS = 500;

/** 导航跳转的最大重试帧数：列表总高在测量回落时会夹掉目标偏移。 */
export const NAVIGATE_RETRY_LIMIT = 6;

/** 导航跳转视为「已对齐」的像素容差。 */
export const NAVIGATE_ALIGN_TOLERANCE = 8;

/**
 * 首屏骨架的最长展示时间。
 *
 * 正常情况下列表在测量收敛后立即展示，这里只兜住「内容长时间持续变化」的情况，
 * 避免用户一直停留在骨架上。
 */
export const LIST_REVEAL_TIMEOUT_MS = 700;

/** 首屏骨架的最短展示帧数，避免在内容到达前的短暂停顿里提前揭示。 */
export const LIST_REVEAL_MIN_FRAMES = 8;

/** 写入估算初值前的最大等待帧数，避免空列表时无限轮询。 */
export const SETTLE_MAX_FRAMES = 300;

/**
 * 远距离免打扰的视口高度倍数阈值。
 *
 * 当用户处于 `free` 自由浏览态、最新目标回合完全在视口外，且距底超过该视口倍数时，
 * 对话完成不强行拉回视口，改由回底按钮未读圆点提示。
 */
export const DISTURB_FREE_VIEWPORT_MULTIPLIER = 1.5;

/** 触屏纵向滑动超过该像素阈值才判定为主动滚动，避免轻点按钮误触发 `free`。 */
export const TOUCH_SCROLL_THRESHOLD_PX = 4;

/** 单批涌入增量超过该字符阈值时启用平滑渐进追平（覆盖代理缓冲一次性大段到达）。 */
export const FINAL_REPLY_STREAMING_CATCHUP_THRESHOLD = 160;
