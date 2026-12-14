package com.interview;

import org.springframework.stereotype.Component;
import java.util.*;

/**
 * 岗位题库 + 知识库（本地数据，不连数据库）。
 * 后来负责题库的同学可以直接在这里增删题目；每题带"参考要点"，作为关键词检索的依据。
 */
@Component
public class QuestionBank {

    /** 一道题：题干 + 考点 + 参考要点（参考要点同时用作知识库依据和评分依据） */
    public record Question(String job, String question, String point, String reference) {}

    private final List<Question> questions = new ArrayList<>();

    public QuestionBank() {
        // ===== Java 后端岗位 =====
        // —— Java 基础（4）——
        questions.add(new Question("java", "讲讲 Java 中 == 和 equals 的区别？",
                "基础语法 / 对象",
                "== 比较引用地址，基本类型比较值；equals 默认比较地址，String、Integer 重写后比较内容。重写 equals 必须同时重写 hashCode，否则放入 HashMap、HashSet 会出现重复。"));
        questions.add(new Question("java", "重载（Overload）和重写（Override）有什么区别？",
                "Java 基础 / 面向对象",
                "重载在同一类，方法名相同参数不同，编译期决定；重写在父子类，方法签名相同子类重新实现，运行期决定。重写要求返回值兼容、不能缩小访问权限、不能抛更大异常，加 @Override 注解。"));
        questions.add(new Question("java", "String 为什么设计成不可变？有什么好处？",
                "Java 基础 / String",
                "String 内部字符数组被 final 修饰且不可修改。好处是线程安全、可以缓存 hash 值适合做 HashMap 的 key、字符串常量池可以复用。频繁拼接应改用 StringBuilder 或 StringBuffer。"));
        questions.add(new Question("java", "Java 中 final 关键字有哪些用法？",
                "Java 基础 / 关键字",
                "修饰类表示不能被继承，修饰方法表示不能被重写，修饰变量表示引用不可再指向其他对象。final 修饰基本类型值不可变，修饰引用类型只是引用不变、对象内容仍可改。"));

        // —— 集合（4）——
        questions.add(new Question("java", "说说 HashMap 的底层实现原理？",
                "集合 / 数据结构",
                "HashMap 基于数组加链表实现，JDK8 后链表长度超过 8 转红黑树。通过 key 的 hash 值计算数组下标，哈希冲突用拉链法解决。负载因子默认 0.75，扩容时重新分布元素。线程不安全，允许 null 键和 null 值。"));
        questions.add(new Question("java", "ArrayList 和 LinkedList 的区别？",
                "集合 / 数据结构",
                "ArrayList 基于动态数组，随机访问快 O(1)，中间插入删除慢需移动元素；LinkedList 基于双向链表，插入删除快，随机访问慢 O(n)。日常查询多用 ArrayList。"));
        questions.add(new Question("java", "ConcurrentHashMap 如何保证线程安全？",
                "集合 / 并发",
                "JDK7 用分段锁 Segment，不同段可并发写；JDK8 改为对数组首节点加 synchronized 加 CAS，锁粒度更细。读操作不加锁，靠 volatile 保证可见性。性能优于 Hashtable 的全表锁。"));
        questions.add(new Question("java", "HashMap 如何解决哈希冲突？扩容过程是怎样的？",
                "集合 / 数据结构",
                "哈希冲突用拉链法，冲突元素挂到同一桶的链表上，链表过长转红黑树。扩容触发条件是元素个数超过容量乘负载因子 0.75，容量扩为原来 2 倍，重新计算下标分布元素。"));

        // —— 并发（3）——
        questions.add(new Question("java", "synchronized 和 Lock 有什么区别？",
                "并发 / 锁",
                "synchronized 是 JVM 关键字，自动加锁释放锁，不可中断，非公平锁；Lock 是接口如 ReentrantLock，需手动 lock 和 unlock 配合 finally，可中断、可设公平锁、支持 tryLock 超时。JDK6 后 synchronized 做了锁升级优化。"));
        questions.add(new Question("java", "线程池的核心参数有哪些？分别什么作用？",
                "并发 / 线程池",
                "核心参数有核心线程数 corePoolSize、最大线程数 maximumPoolSize、空闲存活时间 keepAliveTime、任务队列 workQueue、线程工厂 threadFactory、拒绝策略 handler。提交任务先开核心线程，再入队列，队列满才开到最大线程数，都满则触发拒绝策略。"));
        questions.add(new Question("java", "volatile 关键字的作用是什么？能保证原子性吗？",
                "并发 / 内存模型",
                "volatile 保证可见性和禁止指令重排序，但不保证原子性。一个线程修改后其他线程立即可见。典型场景是双重检查锁单例中修饰实例变量，防止指令重排导致拿到未初始化对象。原子性要用 Atomic 类或锁。"));

        // —— JVM（3）——
        questions.add(new Question("java", "JVM 运行时内存区域是怎么划分的？",
                "JVM / 内存",
                "分为程序计数器、虚拟机栈、本地方法栈、堆、方法区。堆存放对象实例，是 GC 主要区域；虚拟机栈存放栈帧和局部变量；程序计数器记录执行位置，唯一不会 OOM 的区域；方法区 JDK8 后叫元空间用直接内存。"));
        questions.add(new Question("java", "说说 GC 分代收集的思想和常见垃圾收集器。",
                "JVM / 垃圾回收",
                "按对象存活周期分为新生代和老年代。新生代对象朝生夕死用复制算法，分 Eden 和两个 Survivor；老年代存活率高用标记清除或标记整理。常见收集器有 Serial、Parallel、CMS、G1。"));
        questions.add(new Question("java", "什么是类加载的双亲委派模型？有什么好处？",
                "JVM / 类加载",
                "类加载器收到请求先委托父加载器加载，父加载不了自己再加载。好处是保证类的唯一性，避免重复加载，保护 Java 核心类库不被篡改。加载过程包括加载、验证、准备、解析、初始化五步。"));

        // —— 项目 / 场景（4）——
        questions.add(new Question("java", "介绍一个你做过或最熟悉的项目。",
                "项目 / 表达",
                "按背景、目标、技术栈、个人职责、成果来讲，重点说自己负责的模块和用到的技术，如 Spring Boot、MySQL、Redis。避免只罗列名词，要讲清为什么这样选型，最好有可量化的结果。"));
        questions.add(new Question("java", "你遇到过最难解决的技术问题是什么？怎么解决的？",
                "项目 / 问题解决",
                "用 STAR 法则：情境、任务、行动、结果。先说现象和影响，再说排查过程如看日志、复现、定位根因，最后给方案和验证结果，并总结沉淀的经验教训。"));
        questions.add(new Question("java", "你如何保证自己写的代码质量？",
                "项目 / 工程习惯",
                "遵循命名和编码规范、写单元测试覆盖核心逻辑、用 SonarLint 等静态检查、做代码评审、重视异常处理和边界条件、接口做参数校验、用 Git 小步提交并写清 commit 信息。"));
        questions.add(new Question("java", "线上接口响应突然变慢，你会怎么排查？",
                "项目 / 排错",
                "先看监控和日志确认是偶发还是持续，再分层定位：查慢 SQL 和索引、看线程池和连接池是否耗尽、检查 GC 日志有无频繁 Full GC、确认下游服务耗时。定位后用加索引、加缓存、扩容等手段解决并压测验证。"));

        // —— 框架（1）——
        questions.add(new Question("java", "说说你对 Spring Boot 的理解？",
                "框架 / 工程",
                "Spring Boot 基于 Spring，通过自动配置和起步依赖简化配置，内置服务器可直接运行，约定优于配置，适合快速开发 REST 服务。核心注解是 @SpringBootApplication，包含组件扫描和自动配置。"));

        // ===== Web 前端岗位 =====
        questions.add(new Question("web", "什么是事件循环（Event Loop）？",
                "JavaScript / 异步",
                "JS 是单线程的。同步任务进主线程，异步任务进任务队列；主线程执行完同步任务后，循环从队列取异步任务执行。微任务（Promise）优先于宏任务（setTimeout）。"));
        questions.add(new Question("web", "说说 HTML、CSS、JavaScript 各自的作用。",
                "Web 基础",
                "HTML 负责结构（内容骨架），CSS 负责表现（样式布局），JavaScript 负责行为（交互逻辑）。三者分工协作构成网页。"));
        questions.add(new Question("web", "什么是响应式布局？如何实现？",
                "CSS / 布局",
                "响应式布局让页面在不同屏幕尺寸下都有良好显示。常用手段：媒体查询 @media、弹性布局 Flex、栅格 Grid、百分比/vw 相对单位。"));
        questions.add(new Question("web", "DOM 和 BOM 的区别？",
                "JavaScript / 浏览器",
                "DOM 是文档对象模型，操作页面元素（document）；BOM 是浏览器对象模型，操作浏览器窗口（window、location、history 等）。"));
        questions.add(new Question("web", "说说 Flex 布局的常用属性。",
                "CSS / 布局",
                "容器上：display:flex、flex-direction、justify-content（主轴对齐）、align-items（交叉轴对齐）、flex-wrap。子项上：flex、align-self。"));
        questions.add(new Question("web", "什么是闭包？有什么用？",
                "JavaScript / 核心概念",
                "闭包是函数能记住并访问其定义时所在作用域的变量，即使函数在该作用域外执行。常用于数据私有化、函数柯里化、模块模式。"));

        // —— HTML / CSS ——
        questions.add(new Question("web", "说说 CSS 盒模型，标准盒模型和 IE 盒模型有什么区别？",
                "CSS / 盒模型",
                "盒模型由内容 content、内边距 padding、边框 border、外边距 margin 四部分组成。标准盒模型 content-box 的 width 只包含内容区，加上内边距和边框后实际占位更大；IE 盒模型 border-box 的 width 包含内容、内边距和边框。用 box-sizing 可以切换，页面布局通常全局设置 border-box 更方便计算，也不容易把元素撑破。"));
        questions.add(new Question("web", "什么是 BFC？它能解决哪些问题？",
                "CSS / 布局机制",
                "BFC 是块级格式化上下文，可以理解为一个独立的渲染区域，内部元素的布局不影响外部。触发方式有根元素、float 浮动、position 为 absolute 或 fixed、overflow 不为 visible 如 hidden、display 为 inline-block、flex、grid、table-cell 等。常见用途是清除浮动、解决 margin 重叠和外边距塌陷、防止元素被浮动元素覆盖、实现两栏自适应布局。"));
        questions.add(new Question("web", "CSS 选择器优先级是怎么计算的？",
                "CSS / 选择器",
                "优先级按权重比较：内联 style 权重最高，其次是 id 选择器，再是 class、属性选择器、伪类，最后是标签选择器和伪元素，通配符权重为 0。权重不会进位，十一个 class 也压不过一个 id。!important 优先级最高，但不建议滥用。权重相同时后写的样式覆盖前面的，继承来的样式优先级最低。"));
        questions.add(new Question("web", "Grid 布局和 Flex 布局有什么区别？Grid 常用属性有哪些？",
                "CSS / 布局",
                "Flex 是一维布局，主要解决一行或一列的排列和对齐，靠 flex-direction、justify-content、align-items 控制。Grid 是二维布局，同时控制行和列，适合搭整体页面骨架。常用属性有 display: grid、grid-template-columns、grid-template-rows、gap 间距、repeat 和 fr 单位、minmax、grid-area 以及 grid-column、grid-row。实际项目常用 Grid 做大框架、Flex 排组件内部元素。"));
        questions.add(new Question("web", "什么是 HTML 语义化？有什么好处？",
                "HTML / 语义化",
                "语义化是用有含义的标签表达页面结构，例如 header、nav、main、footer、article、section、aside、figure，而不是全用 div 加 class。好处是代码可读、便于团队维护、利于 SEO 收录，屏幕阅读器等无障碍工具能正确识别，移动端解析也更友好。写表单要用 label 关联输入框，图片要写 alt 属性。"));

        // —— JavaScript ——
        questions.add(new Question("web", "讲讲 JavaScript 的原型链，new 操作符做了哪些事？",
                "JavaScript / 原型",
                "每个函数都有 prototype 属性，每个对象都有 __proto__ 指向它的原型。实例的 __proto__ 指向构造函数的 prototype，查找属性时沿原型链一层层往上找，直到 Object.prototype，最后是 null。原型链用来实现继承，instanceof 就是沿原型链判断类型。new 做了四件事：创建空对象、把对象原型指向构造函数的 prototype、执行构造函数并把 this 绑定到新对象、返回这个对象。"));
        questions.add(new Question("web", "JavaScript 中 this 的指向怎么确定？箭头函数有什么不同？",
                "JavaScript / this",
                "this 在运行时确定，不看定义位置。普通函数直接调用时非严格模式指向 window、严格模式是 undefined；作为对象方法调用指向调用它的对象；用 call、apply、bind 可以显式绑定；用 new 调用指向新创建的对象。箭头函数没有自己的 this，取定义时外层作用域的 this，也不能用 new 调用。定时器回调和事件回调里 this 丢失是常见坑，可以用箭头函数或 bind 解决。"));
        questions.add(new Question("web", "Promise 和 async/await 怎么用？异步错误怎么处理？",
                "JavaScript / 异步",
                "Promise 有三种状态 pending、fulfilled、rejected，状态一旦改变不可逆，用 then 处理成功、catch 捕获失败、finally 收尾。Promise.all 等所有成功，Promise.race 取最先完成，Promise.allSettled 拿到全部结果。async 函数返回 Promise，await 等待结果，用 try catch 捕获 reject，能避免回调地狱，代码更像同步写法。多个互不依赖的请求用 Promise.all 并发执行，比串行 await 快很多。"));
        questions.add(new Question("web", "深拷贝和浅拷贝有什么区别？深拷贝怎么实现？",
                "JavaScript / 对象",
                "浅拷贝只复制第一层，引用类型仍然共享同一个地址，Object.assign、展开运算符、数组 slice 都是浅拷贝。深拷贝会递归复制所有层级，修改新对象不影响原对象。常见写法是 JSON.parse 配合 JSON.stringify，但会丢失函数和 undefined，Date 变字符串，也不能处理循环引用。更完善的是递归实现加 WeakMap 解决循环引用，或者用 structuredClone、lodash 的 cloneDeep。"));
        questions.add(new Question("web", "说说你常用的数组方法，map 和 forEach 有什么区别？",
                "JavaScript / 数组",
                "map 遍历并返回一个新数组，长度不变；forEach 只遍历没有返回值，不能链式调用。filter 过滤出符合条件的元素返回新数组，reduce 做累加和聚合，find 和 findIndex 查找元素，some 和 every 判断条件，slice 截取不改变原数组，splice 会修改原数组，concat 合并数组，includes 判断是否包含。实际开发常用 map、filter、reduce 组合做数据转换。"));

        // —— 浏览器 / 网络 ——
        questions.add(new Question("web", "HTTP 缓存是怎么工作的？强缓存和协商缓存有什么区别？",
                "网络 / HTTP 缓存",
                "强缓存由 Cache-Control 的 max-age 和 Expires 控制，命中时浏览器不发请求，直接读本地缓存，状态码 200 并显示 from disk cache。协商缓存由 Last-Modified 和 If-Modified-Since、ETag 和 If-None-Match 控制，浏览器带条件请求去问服务端，资源没变化就返回 304 复用缓存。一般 HTML 设置 no-cache 走协商缓存，JS、CSS 用带 hash 的文件名配合长缓存，发版时文件名变化自动更新。"));
        questions.add(new Question("web", "什么是跨域？CORS 是怎么解决的？",
                "网络 / 跨域",
                "同源策略要求协议、域名、端口三者完全一致，否则就是跨域，浏览器会拦截前端读取响应。CORS 靠服务端返回 Access-Control-Allow-Origin 等响应头放行，非简单请求会先发 OPTIONS 预检请求。携带 cookie 时前端要设置 withCredentials，服务端要返回 Access-Control-Allow-Credentials，而且 Origin 不能写星号。其他方案还有 JSONP、开发环境代理、Nginx 反向代理。"));
        questions.add(new Question("web", "WebSocket 和 HTTP 有什么区别？什么场景用它？",
                "网络 / 实时通信",
                "HTTP 是请求响应模式，客户端不发请求服务端没法主动推送，而且每次请求都要带完整的头信息。WebSocket 通过一次 HTTP 握手升级（Upgrade）后建立全双工长连接，客户端和服务端可以互相主动发消息，开销小、延迟低。适合聊天、实时通知、协同编辑、行情推送。工程上要处理心跳保活和断线重连，简单场景也可以先用轮询或 SSE。"));
        questions.add(new Question("web", "前端性能优化你了解哪些手段？",
                "性能 / 优化",
                "网络层面减少请求数、合并压缩资源、开启 gzip 或 brotli、用 CDN、加缓存、图片懒加载。渲染层面减少重排重绘、避免长列表一次性渲染、用虚拟列表、加骨架屏。代码层面做代码分割按需加载、路由懒加载、防抖节流、减少不必要的渲染。衡量指标看 FCP、LCP 和首屏时间，用 Lighthouse 和 Performance 面板定位瓶颈，不要凭感觉优化。"));
        questions.add(new Question("web", "线上页面打开白屏，你会怎么排查？",
                "性能 / 排错",
                "先打开控制台看报错和 Network 面板，确认是 JS 报错中断渲染、资源 404 还是接口超时。常见原因是打包 publicPath 路径配错、CDN 域名或证书异常、低版本浏览器不支持新语法、路由 history 模式服务端没配 fallback、异步组件加载失败。用 sourcemap 定位报错代码，接入 window.onerror 和监控平台收集日志，再加错误兜底和降级页面。"));

        // —— 框架基础 ——
        questions.add(new Question("web", "Vue 和 React 的响应式原理有什么区别？",
                "框架 / 响应式",
                "Vue2 用 Object.defineProperty 劫持属性的 getter 和 setter，配合依赖收集，数据变化后通知 watcher 更新视图，缺点是无法监听新增属性和数组下标。Vue3 改用 Proxy 代理整个对象，能监听增删和数组操作。React 强调不可变数据，用 setState 触发重新渲染，再通过虚拟 DOM diff 更新真实 DOM，是单向数据流，需要手动优化避免多余渲染。"));
        questions.add(new Question("web", "Vue 和 React 里父子组件、兄弟组件怎么通信？",
                "框架 / 组件",
                "Vue 父传子用 props，子传父用 emit 自定义事件，跨层级用 provide 和 inject，全局状态用 Vuex 或 Pinia，简单场景也可以用 eventBus。React 父传子用 props，子传父靠父组件传回调函数，兄弟组件把状态提升到共同的父级，深层嵌套用 Context，大型项目用 Redux 或 Zustand 管理状态。"));
        questions.add(new Question("web", "什么是虚拟 DOM？diff 算法是怎么做的？",
                "框架 / 渲染",
                "虚拟 DOM 是用 JavaScript 对象描述真实 DOM 的结构和属性，更新时先在内存里比对新旧虚拟 DOM，算出最小差异再批量更新真实 DOM，减少直接操作 DOM 的开销。diff 采用同层比较，不跨层级复用节点，通过 key 标识节点身份，相同 key 才复用。跨层移动节点会被销毁重建，所以列表尽量不用 index 当 key。"));
        questions.add(new Question("web", "前端路由的原理是什么？history 和 hash 模式有什么区别？",
                "框架 / 路由",
                "前端路由让单页应用切换视图时不刷新页面，靠监听 URL 变化渲染对应组件。hash 模式用 # 后面的内容，监听 hashchange 事件，兼容性好、不需要服务端额外配置。history 模式用 pushState 和 replaceState 改地址，监听 popstate，URL 更美观，但刷新或直接访问需要服务端配置 fallback 到 index.html，否则会 404。路由还涉及路由守卫、query 和 params 传参、路由懒加载。"));

        // —— 项目 / 场景 / 行为 ——
        questions.add(new Question("web", "挑一个你做过的前端项目，说说你负责的模块和遇到的难点。",
                "项目 / 表达",
                "按背景、目标、技术栈、个人职责、成果讲清楚，重点说自己负责的模块和实现的页面或组件，用 Vue 还是 React，怎么和后端联调。难点可以从性能优化、首屏加载、兼容问题、复杂交互入手，用 STAR 法则讲情境、任务、行动、结果，最好有可量化的结果，比如首屏从 4 秒降到 1.5 秒。避免只罗列名词，要讲清为什么这样选型。"));
        questions.add(new Question("web", "做一个搜索框，输入后实时请求接口搜索，你会怎么设计？",
                "场景 / 组件设计",
                "先做防抖 debounce，输入停止三百毫秒再发请求，减少请求量。处理竞态：用 AbortController 取消上一次请求，或者用递增标记只渲染最后一次结果。结果可以本地缓存，补充 loading 和空状态提示，键盘支持上下选择、回车确认。中文输入要注意 compositionstart 和 compositionend，输入法拼写过程不触发搜索，避免拼音也被拿去请求。"));
        questions.add(new Question("web", "产品经理临时加需求，但明天就要上线，你会怎么处理？",
                "行为 / 协作",
                "先确认需求背景和目标，判断是不是必须这次上线，再评估工作量和风险。把需求拆成核心功能和可延后部分，优先保证主流程可用，及时同步风险而不是默默硬扛。如果确实做不完，要和产品、测试一起排优先级，砍掉低价值需求，记录技术债放到下个迭代。上线后复盘排期问题，推动需求提前进入评审流程。"));
    }

    /** 取某个岗位的全部题目 */
    public List<Question> byJob(String job) {
        return questions.stream().filter(q -> q.job().equalsIgnoreCase(job)).toList();
    }

    /** 取全部岗位名称 */
    public List<String> jobs() {
        return List.of("java", "web");
    }

    /**
     * 朴素 RAG：按关键词检索知识库。
     * 题目里命中越多关键词，得分越高；返回得分最高的若干条参考要点。
     * 这个方法就是"知识库检索"的落地，命中结果会打印日志证明它真的参与了回答。
     */
    public List<Question> retrieve(String job, String answer, int topN) {
        if (answer == null) answer = "";
        final String text = answer;
        // 简单分词：按常见分隔符切开，取长度>=2 的片段作为关键词
        List<String> keywords = new ArrayList<>();
        for (String part : text.split("[，。！？；,.\s、]+")) {
            if (part.length() >= 2) keywords.add(part);
        }
        // 对每道题算命中分数
        List<Map.Entry<Question, Integer>> scored = new ArrayList<>();
        for (Question q : byJob(job)) {
            int score = 0;
            String pool = q.question() + q.point() + q.reference();
            for (String kw : keywords) {
                if (pool.contains(kw)) score++;
            }
            scored.add(Map.entry(q, score));
        }
        scored.sort((a, b) -> Integer.compare(b.getValue(), a.getValue()));
        return scored.stream()
                .filter(e -> e.getValue() > 0)
                .limit(topN)
                .map(Map.Entry::getKey)
                .toList();
    }
}
