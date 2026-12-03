import { useEffect, useRef } from 'react'
import { displayDate, milestones, type Settings } from './model'

export default function WeddingTimeline({settings}:{settings:Settings}) {
  const listRef=useRef<HTMLOListElement>(null)

  useEffect(()=>{
    const list=listRef.current
    if(!list)return
    const motion=window.matchMedia('(prefers-reduced-motion: reduce)')
    const markers=Array.from(list.querySelectorAll<HTMLElement>('.timeline-marker'))
    let frame=0

    const update=()=>{
      frame=0
      if(motion.matches)return
      const readingLine=window.innerHeight*.63
      const positions=markers.map(marker=>{
        const bounds=marker.getBoundingClientRect()
        return bounds.top+bounds.height/2
      })
      const length=positions[positions.length-1]-positions[0]
      if(length<=0)return
      const progress=Math.max(0,Math.min(1,(readingLine-positions[0])/length))
      list.style.setProperty('--timeline-length',length+'px')
      list.style.setProperty('--timeline-progress',String(progress))
      markers.forEach((marker,index)=>marker.parentElement?.classList.toggle('is-reached',positions[index]<=readingLine))
    }

    const schedule=()=>{
      if(!frame)frame=requestAnimationFrame(update)
    }
    const resizeObserver=new ResizeObserver(schedule)
    resizeObserver.observe(list)
    window.addEventListener('scroll',schedule,{passive:true})
    window.addEventListener('resize',schedule)
    motion.addEventListener('change',schedule)
    schedule()
    return ()=>{
      cancelAnimationFrame(frame)
      resizeObserver.disconnect()
      window.removeEventListener('scroll',schedule)
      window.removeEventListener('resize',schedule)
      motion.removeEventListener('change',schedule)
    }
  },[])

  return <section className="timeline-panel" aria-labelledby="timeline-title">
    <div className="timeline-heading">
      <img className="shell-mark" src="/brand/concha-oficial.svg" alt=""/>
      <h2 id="timeline-title">O nosso caminho até aqui.</h2>
    </div>
    <ol ref={listRef} className="timeline" role="list">
      {milestones.map(([date,title,detail],index)=>{
        const wedding=index===milestones.length-1
        const photo=settings.visual.timeline?.[index]
        return <li className="timeline-step" key={date}>
          <span className="timeline-marker" aria-hidden="true"/>
          <div className="timeline-entry">
            {wedding?<time className="timeline-date" dateTime={settings.wedding_date}>{displayDate(settings.wedding_date)}</time>
              :<span className="timeline-date">{date}</span>}
            <h3>{title}</h3>
            {detail&&<p>{detail}</p>}
            {photo&&<img src={photo} loading="lazy" decoding="async" alt="Jeremias e Yasmin neste momento da história"/>}
          </div>
        </li>
      })}
    </ol>
  </section>
}
