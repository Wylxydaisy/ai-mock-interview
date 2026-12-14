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
