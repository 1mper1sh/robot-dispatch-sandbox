# Robot Dispatch Sandbox · 多机器人调度沙盘

**[在线打开调度沙盘](https://1mper1sh.github.io/robot-dispatch-sandbox/)**　·　[算法对决](https://1mper1sh.github.io/robot-dispatch-sandbox/#race)　·　[卸货让位](https://1mper1sh.github.io/robot-dispatch-sandbox/#yield)　·　[64 车仓库](https://1mper1sh.github.io/robot-dispatch-sandbox/#fleet-64)

四台车刚出发，仓库中间的通道就封了。车要怎么绕？过几步又来了一单，派哪台车去，才能让全队早点收工？

用 MoonBit 规划多车路线、检查冲突和分派新任务。浏览器运行编译成 JavaScript 的同一套算法。你可以逐步回放，也可以在车走到一半时封路或加单。

![第 10 步，F4 已封路，4 号车接到去 A1 的新订单](https://raw.githubusercontent.com/1mper1sh/robot-dispatch-sandbox/main/web/preview.png)

## 打开沙盘

从[算法对决](https://1mper1sh.github.io/robot-dispatch-sandbox/#race)开始，点播放。第 10 步右边的车已经到齐，左边还需要 3 步。点「首次分歧」回到第 1 步，看看两边的 2 号车各往哪儿走。把一侧换成独立寻路，遇到冲突时回放会自动暂停。两组都有无冲突路线时，界面按较慢一组的完工步数计算节省比例。

[卸货让位](https://1mper1sh.github.io/robot-dispatch-sandbox/#yield)里，2 号车正停在卸货点。左边的 1 号车取货后一直等到第 8 步。右边的 2 号车往下让了一格，1 号车第 2 步就送到了。也可以直接看[临时封路和派单](https://1mper1sh.github.io/robot-dispatch-sandbox/#reroute)或[停机后重派订单](https://1mper1sh.github.io/robot-dispatch-sandbox/#outage)。

在单屏地图上点「编辑地图」，可以调整货架和车辆位置。「保存场景」会把地图、起终点和策略存成 JSON。「导入 JSON」也能读取「对比策略」导出的文件，按原场景重新计算。网页导入支持 1 到 64 台车，文件上限 2 MB。动态调度的事件和连续取送的订单另由预设提供。

需要离线演示时，登录 GitHub 后打开 [最近一次成功的构建](https://github.com/1mper1sh/robot-dispatch-sandbox/actions/workflows/check.yml?query=branch%3Amain+is%3Asuccess)，点进运行记录，在页面下方的 **Artifacts** 下载 `robot-dispatch`。解压后用浏览器打开 `robot-dispatch.html`，可以离线运行。

先点「动态调度」→「播放示例」。四台车原定第 10 步到齐。第 2 步，F4 封路，车辆从当时的位置绕行，完工时间推迟到第 14 步。第 10 步，A1 新增一单。这时 2 号车和 4 号车都已空闲，派 2 号车要到第 20 步才能收工，派 4 号车仍能在第 14 步收工。

点调度记录可以回到事件发生的那一步。点「清空事件」可以自己试。选择「封路 / 解封」后点空地，再点橙色路障就能恢复通行。选择「追加订单」后点一个新终点。全队都在忙时，沙盘会沿当前计划快进到第一辆车空闲的时刻再派单。调度按时间顺序追加，要修改过去的事件可以先撤销后续记录。

| 场景 | 可以试什么 | 预设地图上的结果 |
| --- | --- | --- |
| 十字路口 | 用独立寻路走两步，再切到时空预约 | 两车第 2 步同时到达中心。预约后 2 号车多等 1 步，第 5 步全部到站 |
| 窄道会车 | 先选时空预约，再选双车联合搜索。点「编辑地图」，在通道中央正下方加一格货架 | 按编号预约失败。联合搜索用 6 步通过。封住避让格后无解，点「还原」可复原 |
| 仓储调度 | 选择「CBS 冲突搜索」，点「查看改路过程」，切换「改路前」和「改路后」 | 独立寻路有 2 次冲突。按编号预约用 13 步，CBS 用 10 步，两种方案均无冲突 |

仓库的 CBS 回放显示最终方案经过的 8 次改路。第一次改路让 2 号车避开了第 3 步的冲突，后面却多出了新的冲突。点左右箭头逐次对比，点「最终方案」回到完整路线。

彩色虚线框表示同色车辆的终点。时间轴从第 0 步开始计数，总步数取最后一台车到站的时刻。等待步数按所有车累加，到站后的停留不计入等待。

## 从源码运行

调度引擎和命令行示例只依赖 [MoonBit](https://www.moonbitlang.com/download/)，已用 `moonc 1.0.0-rc3` 验证。`adaptive.mbt` 负责选路，`cbs.mbt` 解决冲突，`dispatch.mbt` 和 `shift.mbt` 负责派单与连续取送，`audit.mbt` 独立校验轨迹。`bridge/main.mbt` 把同一套引擎编译给网页调用。构建离线网页还需要 Node.js 24 和 POSIX shell。

```sh
git clone https://github.com/1mper1sh/robot-dispatch-sandbox.git
cd robot-dispatch-sandbox
moon version --all
moon run examples/crossing
sh scripts/build.sh
node scripts/offline.mjs
```

`moon run` 先打印独立寻路的轨迹，第 2 步两车相撞，输出 `Verified collisions: 1`。接着 2 号车等 1 步，两车在第 5 步全部到站，输出 `Verified collisions: 0`。最后两条命令生成 `dist/robot-dispatch.html`。开发网页时也可以在构建后运行 `python3 -m http.server 8000 --directory web`，访问 `http://localhost:8000`。

## 连续取送

点击「连续取送」后播放，或直接点击事件跳转。12 单陆续进入四车仓库，第 8 单为急单。默认 1 号车在第 1 步停机，第 18 步恢复。第 1 单重新排队，第 11 步由 3 号车接手，全队第 59 步交完货。取消停机后可对照正常班次的 54 步。

v0.4.0 的 `run_shift` 增加了默认开启的 `yield_idle` 参数。取货后发现两台车目标重合时，事件记录会标记 `blocked`。如果挡路的是空闲车，调度器会尝试让它移到相邻空位，全队路线通过校验后才执行，记录 `yield`。停机车辆会留在原地。一次让位最多尝试四种相邻停车组合，共用一次规划预算。多车连锁挪车或远处停车位超出这一策略的范围。

`run_shift(width, height, walls, starts, orders, horizon~, outage?, yield_idle=true, budget=50000)` 返回逐步位置、事件、完成数和实际时长。`Order` 包含 `release`、`pickup`、`delivery`、`priority`。按优先级从高到低派发已释放的任务，同级按释放时间与输入顺序。比较候选车接单后的全队完工时间，再比较取货时间。每次规划单独使用一份预算。到达取货点后才规划送货路段。可传入一段停机区间 `Outage { robot, start, end }`，已装车的订单随原车等待恢复。仿真达到 `horizon` 仍有未送达订单时返回 `horizon`，可检查最后一个事件与各车位置。局部派单无法保证每个班次都能完成，也无法保证整个班次的完工时间最短。

例如，0 号车出发后停机，1 号车接手还没取货的订单。`shift.completed` 为 1，`shift.events` 记录了订单重新排队和派发的时间。

```moonbit
let order : @dispatch.Order = { release: 0, pickup: 2, delivery: 7, priority: 1 }
let outage : @dispatch.Outage = { robot: 0, start: 1, end: 6 }
let shift = @dispatch.run_shift(5, 2, [], [0, 4], [order], horizon=20, outage~)
```

## 16 车仓库回放

选择「大型仓库」，车数可在 16、32、64 之间切换。保留默认 16 车，点「定位冲突」。在第 146 步，10 号车和 16 号车打算同时进入 16 号车的终点。点「查看改路」，只有 10 号车换了路线。它单独走最快也需要 152 步，改路后全队一起走也只用 152 步。这个场景采用下方 Moving AI 仓库 random 第 5 组前 16 个任务。

「全图」恢复视野，放大后可拖动，点车辆列表可定位单车。「流量热图」统计整条路线逐步占用各格的次数，蓝、绿、橙、红依次表示 1、2、3、4 次及以上。用「对比策略」对当前地图重新求解并导出 CSV 或 JSON。

## 自适应规划

```moonbit
let result = @dispatch.plan_adaptive(5, 2, [5, 6, 8, 9], [
  { start: 0, goal: 4 }, { start: 4, goal: 0 },
])
```

先看 `result.plan.status`。`ok` 表示找到了无冲突路线，`optimal` 为真表示已证明全队完工时间最短。`lower_bound` 记录单车最短路中最长的用时，独立规划未成功时为 `None`。`strategy` 记录独立路线、正序预约、倒序预约、长路线优先或 CBS（`independent`、`forward`、`reverse`、`longest`、`cbs`）。`states` 统计已使用的低层搜索状态。默认 `budget=50000`，所有阶段共用，每次预约最多取总预算的五分之一。优先复用安全路线。冲突时把可通行的连续时段视作一个搜索状态，记录最早到达时间。相同区间内早到的车可以原地等待，进入下一个格子时仍检查迎面换位及停车占用。可设 `safe_intervals=false` 恢复逐时刻搜索。逐时刻模式在正序、倒序都失败时会把剩余预算留给 CBS。正序、倒序都没达到下界时，三台车以上会再试一次长路线优先。按各车独立最短路的长度降序排列，同长的按车辆编号排列。先比较全队完工时间，再比较各车到站时间之和。如果达到下界便直接返回。如果还没有路线，会检查两辆车是否必须在无岔路且不能绕行的通道里互换顺序。能证明这种情况时返回 `strategy="corridor"` 和 `status="impossible"`。其余情况继续 CBS，按需缓存终点的静态距离。预算耗尽时保留已有可行方案并标记 `optimal=false`，没有可用路线时返回 `budget`。可选的 `trace` 只记录成功的 CBS 分支。

## 在 MoonBit 中使用

[Mooncakes 包](https://mooncakes.io/docs/1mper1sh/dispatch) v0.4.0 中，`plan_adaptive` 会尝试长路线优先预约，并能识别一类窄道无解情况。`run_shift` 默认允许空闲车让出卸货点。若要复现 v0.3.0 的原地等待行为，传入 `yield_idle=false`。

v0.2.0 起可以用 `dispatch_next` 处理封路和新订单，用 `Cbs` 规划多车路线，用 `trace` 查看每次改路的原因。原来使用 v0.1.0 的双车示例可以照常运行，`Joint` 现在使用联合 A*。

```sh
moon add 1mper1sh/dispatch@0.4.0
```

可运行的[命令行示例](https://github.com/1mper1sh/robot-dispatch-sandbox/tree/main/examples/crossing)在 `moon.pkg` 中导入 `1mper1sh/dispatch`，通过 `@dispatch` 调用库。下面两台车要在五格长的通道内交换位置，第 7 格是避让位。

```moonbit
let jobs : Array[@dispatch.Job] = [{ start: 0, goal: 4 }, { start: 4, goal: 0 }]
let walls = [5, 6, 8, 9]
let result = @dispatch.plan(5, 2, walls, jobs, @dispatch.Joint)
let checked = @dispatch.audit(5, 2, walls, jobs, result.paths)
```

格子从左上角的 0 开始，编号为 `y * width + x`。宽高各为 1 到 256。车辆每步可上下左右走一格或原地等待，第一次到站后就停在该格。每辆车的起点必须不同。规划时只考虑格子占用和相向换位，车身尺寸、转向时间和加速度都在模型之外。

- `plan(width, height, walls, jobs, mode, budget=50000, trace?)` 返回 `Plan`。`paths[i][0]` 是第 i 辆车的起点。短轨迹结束后按最后一个位置计算。`duration` 为总步数，`waits` 按输入顺序记录各车等待步数。`Cbs` 的初始寻路和全部重规划共用一份状态预算，其他策略每次搜索单独计数。
- `dispatch_next(width, height, walls, jobs, order?, budget=50000)` 接收当前快照。把每辆车此刻的位置填入 `start`，原任务的终点填入 `goal`。只改地图时，直接返回重新规划的 `plan`。指定 `order=新终点` 时，逐台尝试 `start == goal` 的空闲车。每台候选车独享一次 CBS 搜索预算。对成功的方案，先比较全队完成时间，再比较接单车的到站时间，最后按车辆下标打破平局。`assigned` 是选中的下标，`bids` 记录各车的结果和相对用时。全部车辆忙碌时返回 `busy`，调用方可在下一次到站时重试。
- `audit(width, height, walls, jobs, paths)` 也能检查外部提供的路线。跳格、穿墙、起终点错误或到站后离开会返回 `None`。`Some([])` 表示轨迹合法且无冲突。每条冲突记录含时刻 `tick`、从 0 开始的车辆下标 `first` 和 `second`、位置 `cell` 和是否对穿 `swap`。对穿时 `cell` 是第一辆车这一步的落点。

| 策略 | 处理方式 | 局限 |
| --- | --- | --- |
| `Independent` | 分别用 A* 求最短路，再校验全部轨迹 | 路线可能重叠或相向对穿 |
| `Reserved` | 按输入顺序运行时空 A*，按格子和时刻查询前车的移动与停车记录 | 成败受车辆顺序和前车选路影响 |
| `Joint` | 从两个终点分别反向广搜，再用联合 A* 求两车都到站的最短用时 | 仅支持两台车。状态数最多随空格数的平方增长 |
| `Cbs` | 遇到冲突就分别尝试让其中一辆车改路，优先检查所有车最早能到齐的方案 | 冲突密集时分支增长快，可能用尽预算 |

在仓库预设里，四辆车按编号预约需要 13 步。用 `@dispatch.Cbs` 规划时，先让每辆车独立寻路。若第 3 步两辆车要进同一格，就分两条支路分别禁止其中一辆在第 3 步进入该格。若两车迎面换位，就分别限制对应方向的一次移动。每次只重算受限制的车，已经到站的车继续占用终点。第一个按总步数取出的无冲突方案用时 10 步，优化目标是最后一辆车的到站时间。

调用 `plan` 时传入 `trace=steps`，其中 `steps` 是一个 `Array[@dispatch.Revision]`。每次调用会先清空这个数组。CBS 成功后，数组按顺序记录最终分支上的改路过程。`before` 是改路前的方案，`before.conflicts[0]` 是这次处理的冲突，`robot` 是要改路的车在输入中的下标。

两台车可以同时走。假设绕过货架后，甲车至少还需 4 步，乙车至少还需 7 步，两车最快也要 7 步才能全部到站。联合 A* 用这个下界加上已走步数给候选路线排序。到站的车会停住，后续每一步都要检查同格碰撞和相向换位。

`ok` 和 `collision` 都带完整轨迹，后者供查看冲突。`priority` 表示既定预约下无法安排后车，换顺序仍可能成功。`impossible` 表示已确认当前条件下无解。`budget` 表示提前达到搜索上限，可行性待定。`invalid` 表示输入有误。能定位失败车辆时，`failed` 给出它在输入中的下标。

## 验证

```sh
moon check
moon test
moon test --target js
sh scripts/build.sh
node scripts/check.mjs
moon package --list
```

`planner_wbtest.mbt` 遍历 3×2 网格的全部 64 种障碍布局，组合不同的双车起点和不同的双车终点，共 6,240 个案例。每个案例都用朴素的双车广度优先搜索核对联合 A* 的有无解和最短用时，所有有解案例还会核对 CBS 的用时并独立校验轨迹。联合搜索找到解时，完成时间至少等于两条独立最短路中较长的那条。时空预约成功时，联合搜索的完成时间应小于或等于预约方案。另有一个 64×64 空地图测试，两车从对角出发互换位置，默认 50,000 个联合状态的预算下，126 步全部到站。

`loop_wbtest.mbt` 枚举 2×2 环道上三台车的 576 种起终点组合，用独立广度优先搜索核对全部 288 个有解案例的 CBS 和自适应规划最短用时，并检查每条轨迹。`shift_wbtest.mbt` 在两车取送四单的过程中，分别让每台车在第 0 至 7 步停机 1、4 或 10 步。48 组测试逐步检查停车和避碰，按事件核对订单归属、取货位置和交付次数。两组测试都随 `moon test` 运行。

`scripts/check.mjs` 用编译出的 JS 接口检查三张预设地图上每次改路的约束和车辆，四车仓库的 24 种优先顺序均能通过，用时 13 或 14 步。脚本还检查 256 台车各走一条 16 格的平行通道，逐格核对全部轨迹。校验器在每一步按车辆落点分组，只检查落在同一格的车和可能迎面换位的车。

动态示例的测试逐步核对车辆位置、格子占用、相向换位和封路生效时间，并验证延后派单、解封及无解操作的回退。每个新订单只指定一个终点。仿真按离散步推进，每次调度只处理当时已知的任务。

时空预约的思路参考 David Silver 的 [Cooperative Pathfinding](https://ocs.aaai.org/Papers/AIIDE/2005/AIIDE05-020.pdf)。代码采用 [MIT 许可](LICENSE)。

大型仓库预设和基准数据来自 [Moving AI Lab](https://www.movingai.com/benchmarks/) 的 MAPF 数据集，遵循 [Open Data Commons Attribution 1.0](https://opendatacommons.org/licenses/by/1-0/)。网页按 `warehouse-10-20-10-2-1` 的货架布局生成网格，把 random 第 5 组的前 16、32 或 64 对坐标转成行优先编号。

## 复跑 600 组多车测试

从 [Moving AI MAPF](https://www.movingai.com/benchmarks/mapf/index.html) 下载下表每张地图的 `.map.zip`、`.map-scen-random.zip` 和 `.map-scen-even.zip` 到同一目录。脚本用 Python 3 读取原始压缩包，保留每个场景前 4、8、16 对起终点，按本库的四方向移动和到站停车规则规划。每次调用共用 50,000 个低层状态，反向距离表与冲突检查只计入耗时。每条成功路线都由独立 JS 校验器逐步检查。

```sh
sh scripts/build.sh
node scripts/benchmark.mjs /path/to/archives results
```

| 地图 | 案例 | CBS 成功 | 自适应成功 | 自适应确认最优 |
| --- | ---: | ---: | ---: | ---: |
| `empty-16-16` | 150 | 150 | 150 | 150 |
| `random-32-32-20` | 150 | 147 | 150 | 150 |
| `maze-32-32-2` | 150 | 66 | 149 | 149 |
| `warehouse-10-20-10-2-1` | 150 | 113 | 150 | 150 |
| 合计 | 600 | 476 | 599 | 599 |

`results.csv` 和 `results.json` 记录每组的状态、耗时和步数，以及自适应方案的总行程用时、搜索状态数、策略、下界与最优性。两种算法都完成的 476 组完工时间相同。v0.3.0 只能确认可行的 20 组迷宫任务，加入长路线优先后全部达到完工时间下界。

剩余 1 组在本项目的到站停车规则下无解。迷宫 even 第 21 组的 16 车任务中，10 号车从 951 前往 1010，15 号车从 237 前往 1012。两车必须从相反方向穿过 1010、1011、1012。中间没有避让位，先到终点的车又会挡住另一辆车。基准脚本移除其余 14 台车，独立用双车广度优先搜索验证了无解。不同车数共享部分起终点，表中数字只描述这组场景。

运行 `node scripts/benchmark.mjs /path/to/archives timed timed` 使用逐时刻预约作对照，得到 535 组可行、533 组最优。两种算法的状态单位不同，区间搜索用一个状态表示一个格子的整段安全时间。相同状态上限下，实际计算量和运行时间可能不同。

运行 `node scripts/benchmark.mjs /path/to/archives fleet fleet` 使用仓库 random 的全部 25 个文件，分别取前 32 台和 64 台车，额外产生 50 组测试。32 车每组上限 50,000，64 车每组上限 250,000。两档各 25 组均得到最短完工方案。网页使用相同的预算，选用第 5 个文件。单次规划的最短完工时间只针对当前已知起终点，后续新订单会改变调度结果。
