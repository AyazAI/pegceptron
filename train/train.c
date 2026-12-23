// Trains the pegs of the marble board.
//
// Pick a peg, move it, remove it or put one back, drop the marbles that could notice again, and keep
// the change if the votes get better (or, early on, only slightly worse). Repeat about a million times.
//
// usage: train grids.bin trainPerKind totalPerKind seconds seed board.txt [key=value ...]
// Build with -ffp-contract=off, or the marbles will not fall the way they do in JavaScript.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <math.h>
#include <omp.h>
#define G 12
#define K 4
#define PX (G*G)
#define MAXR 40
#define MAXM 64
#define KK (K+2)   // four answers, then stuck, then slots that count for nobody
static int ROWS=14, M=8;   // peg rows, practice marbles per cell
static double E=0.1, GR=20, JIT=0.02, VJ=0.05;   // same numbers as PHYS in src/engine.mjs
static double RM=0.26, RP=0.13; static const double DT=1.0/120;
static int GUT=0; static float BETA=0.3f; static double LOST=1.0;
typedef struct { unsigned char on; double x,y; } Peg;   // absolute position inside its own cell
static Peg P[MAXR*G]; static int NS=16,lab[64];   // slots along the bottom and the answer each one votes for
typedef unsigned long long u64;
static __thread u64 rs;
static double U(void){ rs^=rs<<13; rs^=rs>>7; rs^=rs<<17; return (rs>>11)*(1.0/9007199254740992.0); }
static double Nrm(void){ return sqrt(-2*log(U()+1e-300))*cos(6.283185307179586*U()); }

typedef struct { double x,y,vx; } Start;
#define CK 16
#define NCK 91
typedef struct { double x,y,vx,vy,lx,ly; } Mid;
typedef struct { short n; Mid ck[NCK]; signed char bin; u64 vis[MAXR*G*4/64+1]; } Path;  // quarter cells visited
#define SETB(b,i) (b[(i)>>6]|=1ull<<((i)&63))
#define GETB(b,i) (b[(i)>>6]>>((i)&63)&1)

// One marble, start to finish. alt replaces peg number ai when ai>=0. Only + - * / sqrt, so JS gives the same bits.
// Checkpoints (every CK steps) let training restart a marble just before it meets a changed peg.
static int drop(Start s,int ai,const Peg*alt,u64*vis,Path*rec,const Mid*from,int t0){
  double x=s.x,y=s.y,vx=s.vx,vy=0,lx=x,ly=y; if(from){x=from->x;y=from->y;vx=from->vx;vy=from->vy;lx=from->lx;ly=from->ly;} const double R=RM+RP,R2=R*R;
  for(int t=t0;t<1440;t++){
    if(rec&&t%CK==0){rec->ck[t/CK]=(Mid){x,y,vx,vy,lx,ly};rec->n=t/CK+1;}
    if(t%64==63){double a=x-lx,b=y-ly; if(a*a+b*b<.0025)return -1; lx=x;ly=y;}
    vy+=GR*DT; x+=vx*DT; y+=vy*DT;
    if(x<RM){x=RM; if(vx<0)vx=-vx*E;} else if(x>G-RM){x=G-RM; if(vx>0)vx=-vx*E;}
    if(y>=ROWS){int b=(int)(x*NS/G); return b<0?0:b>=NS?NS-1:b;}
    int c0=(int)(x-R+1)-1,c1=(int)(x+R),r0=(int)(y-R+1)-1,r1=(int)(y+R);
    if(c0<0)c0=0; if(c1>G-1)c1=G-1; if(r0<0)r0=0; if(r1>ROWS-1)r1=ROWS-1;
    for(int r=r0;r<=r1;r++)for(int c=c0;c<=c1;c++){
      int i=r*G+c; const Peg*p=i==ai?alt:&P[i]; if(!p->on)continue;
      double dx=x-p->x,dy=y-p->y,d2=dx*dx+dy*dy;
      if(d2<R2&&d2>0){ double d=sqrt(d2),nx=dx/d,ny=dy/d; x=p->x+nx*R; y=p->y+ny*R;
        double vn=vx*nx+vy*ny; if(vn<0){vx-=(1+E)*vn*nx; vy-=(1+E)*vn*ny;} }
    }
    if(vis){int q=((int)(y*2))*G*2+(int)(x*2); if(q>=0)SETB(vis,q);}
  }
  return -1;
}
static unsigned char *X; static int NT,NALL,B;
static Start st[PX][MAXM]; static Path path[PX][MAXM]; static int cnt[PX][KK];
static float (*S)[K]; static int *batch; static unsigned char *Xb,*Yb;   // batch
static int *lst[PX],ln[PX];
static double W[PX];
#pragma GCC push_options
#pragma GCC optimize("fast-math")
static inline float fexp(float v){ v=v<-60?-60:v; union{float f;int i;}u; float t=v*1.442695041f; float f=__builtin_floorf(t); float z=t-f;
  u.f=1.f+z*(0.6931472f+z*(0.2402265f+z*(0.0555041f+z*0.0096181f))); u.i+=(int)f<<23; return u.f; }
static double lossOf(float (*s)[K]){ double L=0;
  #pragma omp simd reduction(+:L)
  for(int n=0;n<B;n++){ float t=s[n][Yb[n]],q=0; for(int k=0;k<K;k++)q+=fexp(BETA*(s[n][k]-t)); L+=__builtin_logf(q); }
  return L/B; }
#pragma GCC pop_options
static void build(void){ memset(S,0,sizeof(float)*K*B);
  for(int p=0;p<PX;p++)for(int j=0;j<ln[p];j++)for(int k=0;k<K;k++)S[lst[p][j]][k]+=(float)cnt[p][k]/M; }
static void newBatch(void){ for(int p=0;p<PX;p++)ln[p]=0;
  for(int n=0;n<B;n++){int k=n%K,i=(int)(U()*NT); unsigned char*x=X+(size_t)(k*NALL+i)*PX; Yb[n]=k; for(int p=0;p<PX;p++)if(x[p])lst[p][ln[p]++]=n;}
  for(int p=0;p<PX;p++)W[p]=(double)ln[p]/B; }
static void newStarts(void){ for(int p=0;p<PX;p++)for(int m=0;m<M;m++)st[p][m]=(Start){p%G+.5+JIT*(2*U()-1),p/G+.5+JIT*(2*U()-1),VJ*(2*U()-1)}; }
static void runAll(void){
  #pragma omp parallel for schedule(dynamic,4)
  for(int p=0;p<PX;p++){memset(cnt[p],0,sizeof cnt[p]); for(int m=0;m<M;m++){Path*q=&path[p][m]; memset(q->vis,0,sizeof q->vis); q->bin=drop(st[p][m],-1,0,q->vis,q,0,0); cnt[p][q->bin<0?K:lab[q->bin]]++;}}
}
static void recount(void){memset(cnt,0,sizeof cnt);for(int p=0;p<PX;p++)for(int m=0;m<M;m++){int b=path[p][m].bin;cnt[p][b<0?K:lab[b]]++;}}
static double GT[PX][K]; // slope of the loss in each cell's landing odds; the loss is convex, so the slope gives a safe early 'no'
static void slopes(void){memset(GT,0,sizeof GT);static float (*g)[K];if(!g)g=malloc(sizeof(float)*K*B);
  for(int n=0;n<B;n++){float q=0,e[K];for(int k=0;k<K;k++)q+=e[k]=fexp(BETA*(S[n][k]-S[n][Yb[n]]));for(int k=0;k<K;k++)g[n][k]=BETA*(e[k]/q-(k==Yb[n]))/B;}
  for(int p=0;p<PX;p++)for(int j=0;j<ln[p];j++)for(int k=0;k<K;k++)GT[p][k]+=g[lst[p][j]][k];}
static double lost(void){double a=0,b=0;for(int p=0;p<PX;p++){a+=W[p]*cnt[p][K]/M;b+=W[p];}return a/b;}
static int okPeg(int i,const Peg*p){ int r=i/G,c=i%G; if(r<G){double dx=p->x-c-.5,dy=p->y-r-.5; if(dx*dx+dy*dy<(RM+RP+.09)*(RM+RP+.09))return 0;} return 1; }
static void rnd(int i,Peg*p){ do{p->on=1;p->x=i%G+U();p->y=i/G+U();}while(!okPeg(i,p)); }
static void test(double*acc,double*exact,double*lo){ // fresh random marbles, one per inked cell and three per inked cell
  static int T[PX][200]; 
  #pragma omp parallel
  { rs=88172645463325252ull*(omp_get_thread_num()*2+1);
  #pragma omp for schedule(dynamic,4)
  for(int p=0;p<PX;p++)for(int m=0;m<200;m++)T[p][m]=drop((Start){p%G+.5+JIT*(2*U()-1),p/G+.5+JIT*(2*U()-1),VJ*(2*U()-1)},-1,0,0,0,0,0); }
  double a[3]={0},l=0,tot=0;
  for(int k=0;k<K;k++)for(int i=NT;i<NALL;i++){ unsigned char*x=X+(size_t)(k*NALL+i)*PX;
    for(int v=0;v<3;v++){ int m=v==0?1:v==1?3:200; int s[K]={0};
      for(int p=0;p<PX;p++)if(x[p])for(int j=0;j<m;j++){int b=T[p][v==2?j:(int)(U()*200)]; if(b>=0){if(lab[b]<K)s[lab[b]]++;} else if(v==2)l++; if(v==2)tot++;}
      int bst=0,tie=1; for(int q=1;q<K;q++)if(s[q]>s[bst]){bst=q;tie=1;}else if(s[q]==s[bst])tie++;
      if(s[k]==s[bst])a[v]+=1.0/tie; } }
  int n=K*(NALL-NT); acc[0]=a[0]/n;acc[1]=a[1]/n;*exact=a[2]/n;*lo=l/tot; }
static void save(const char*nm){FILE*f=fopen(nm,"w");for(int i=0;i<ROWS*G;i++)fprintf(f,"%d %.17g %.17g\n",P[i].on,P[i].x,P[i].y);for(int i=0;i<NS;i++)fprintf(f,"%d ",lab[i]);fclose(f);}
int main(int c,char**v){ long nextSnap=0;int snap=1,nsnap=0;
  NT=atoi(v[2]);NALL=atoi(v[3]);double secs=atof(v[4]);int seed=atoi(v[5]);char*out=v[6];double T0=0.0005;B=8192;char*init=0;int refresh=400;double ROWP=.1,DEN=.2;int M0=8,M1=40;
  for(int i=7;i<c;i++){char*e=strchr(v[i],'=');*e++=0;double d=atof(e);
    if(!strcmp(v[i],"rows"))ROWS=d;else if(!strcmp(v[i],"m"))M0=d;else if(!strcmp(v[i],"m1"))M1=d;else if(!strcmp(v[i],"slots"))NS=d;else if(!strcmp(v[i],"jit"))JIT=d;else if(!strcmp(v[i],"vj"))VJ=d;else if(!strcmp(v[i],"snap"))snap=d;else if(!strcmp(v[i],"rm"))RM=d;else if(!strcmp(v[i],"rp"))RP=d;else if(!strcmp(v[i],"gut"))GUT=d;else if(!strcmp(v[i],"den"))DEN=d;else if(!strcmp(v[i],"lost"))LOST=d;else if(!strcmp(v[i],"e"))E=d;else if(!strcmp(v[i],"g"))GR=d;
    else if(!strcmp(v[i],"beta"))BETA=d;else if(!strcmp(v[i],"t0"))T0=d;else if(!strcmp(v[i],"b"))B=d;else if(!strcmp(v[i],"refresh"))refresh=d;else if(!strcmp(v[i],"init"))init=e;else if(!strcmp(v[i],"off"))ROWP=d;}
  FILE*f=fopen(v[1],"rb");size_t sz=(size_t)K*NALL*PX;X=malloc(sz);if(fread(X,1,sz,f)!=sz)return puts("short data"),1;fclose(f);
  rs=1234567ull*(seed+1)+99; S=malloc(sizeof(float)*K*B);Yb=malloc(B);for(int p=0;p<PX;p++)lst[p]=malloc(4*B);
  for(int i=0;i<NS;i++)lab[i]=i%K; int NP=ROWS*G; for(int i=0;i<NP;i++){rnd(i,&P[i]);P[i].on=U()<DEN;} if(M1<M0)M1=M0;M=M0;
  if(init){FILE*g=fopen(init,"r");for(int i=0;i<NP;i++){int on;if(fscanf(g,"%d %lf %lf",&on,&P[i].x,&P[i].y)!=3)return puts("bad init"),1;P[i].on=on;}for(int i=0;i<NS;i++)if(fscanf(g,"%d",&lab[i])!=1)return puts("bad init"),1;fclose(g);}
  newBatch();newStarts();runAll();build();slopes();double L=lossOf(S)+LOST*lost();
  int nth=omp_get_max_threads(); 
  typedef struct{int i,na;Peg q;double L;short p[PX*MAXM];unsigned char m[PX*MAXM];signed char b[PX*MAXM];float(*s)[K];}Try;
  Try*tr=malloc(sizeof(Try)*nth);for(int t=0;t<nth;t++)tr[t].s=malloc(sizeof(float)*K*B);
  double t0=omp_get_wtime(),tl=t0;long it=0,acc=0,aff=0;u64 sd[64];for(int t=0;t<nth;t++)sd[t]=rs*(2*t+3)+t;double Temp=T0,fr=0;
  while(1){ double now=omp_get_wtime();fr=(now-t0)/secs;if(fr>=1)break;Temp=T0*(1-fr)*(1-fr);double thr=L-Temp*log(U()+1e-300);if(M0<M1){int m=M0+(M1-M0)*fr*fr;if(m!=M){M=m;runAll();build();slopes();L=lossOf(S)+LOST*lost();thr=L;}}
    #pragma omp parallel num_threads(nth)
    {int t=omp_get_thread_num();rs=sd[t];Try*y=&tr[t];
      y->i=U()*NP;Peg o=P[y->i],q=o;double u=U();
      if(!o.on||u<.25)rnd(y->i,&q);else if(u<.25+ROWP)q.on=0;
      else{double sg=u<.6?.15:.04;int n=0;do{q.x=o.x+sg*Nrm();q.y=o.y+sg*Nrm();n++;}while(n<50&&!(q.x>=y->i%G&&q.x<y->i%G+1&&q.y>=y->i/G&&q.y<y->i/G+1&&okPeg(y->i,&q)));if(n>=50)q=o;}
      y->q=q; // which marbles can notice: those that came near the old or the new spot
      u64 mask[MAXR*G*4/64+1]={0};const double R=RM+RP+.05;
      for(int w=0;w<2;w++){const Peg*z=w?&q:&o;if(!z->on)continue;for(int a=(int)((z->y-R)*2)-1;a<=(int)((z->y+R)*2);a++)for(int b=(int)((z->x-R)*2)-1;b<=(int)((z->x+R)*2);b++)if(a>=0&&b>=0&&a<2*ROWS&&b<2*G){
        double ex=fmax(fmax(b*.5-z->x,z->x-b*.5-.5),0),ey=fmax(fmax(a*.5-z->y,z->y-a*.5-.5),0);if(ex*ex+ey*ey<R*R)SETB(mask,a*G*2+b);}}
      int w0=1e9,w1=-1;for(int w=0;w<=ROWS*G*4/64;w++)if(mask[w]){if(w<w0)w0=w;w1=w;}
      static __thread int D[PX][KK];memset(D,0,sizeof D);double lin=0;y->na=0;double dl=0,wt=0;
      for(int p=0;p<PX;p++){wt+=W[p];if(!ln[p])continue;int d[KK]={0},ch=0;
        for(int m=0;m<M;m++){u64 h=0;for(int w=w0;w<=w1;w++)h|=path[p][m].vis[w]&mask[w];if(!h)continue;
          const Path*h2=&path[p][m];int k0=0;
          while(k0+1<h2->n){const Mid*a=&h2->ck[k0];
            // distance covered in one checkpoint gap is under |v|*gap + g*gap^2/2
            double sp=sqrt(a->vx*a->vx+a->vy*a->vy)*CK*DT+GR*CK*DT*CK*DT*.5+R;
            int near=0;for(int w=0;w<2;w++){const Peg*c=w?&q:&o;if(!c->on)continue;double ex=a->x-c->x,ey=a->y-c->y;if(ex*ex+ey*ey<sp*sp)near=1;}
            if(near)break;k0++;}
          int b=drop(st[p][m],y->i,&q,0,0,&h2->ck[k0],k0*CK),ob=h2->bin;y->p[y->na]=p;y->m[y->na]=m;y->b[y->na++]=b;int lb=b<0?K:lab[b],lo=ob<0?K:lab[ob];if(lb!=lo){d[lb]++;d[lo]--;ch=1;}}
        if(ch){dl+=W[p]*d[K]/M;for(int k=0;k<K;k++)lin+=GT[p][k]*d[k]/M;memcpy(D[p],d,sizeof d);}}
      if(L+lin+LOST*dl/wt>thr){y->L=1e9;}else{memcpy(y->s,S,sizeof(float)*K*B);
      for(int p=0;p<PX;p++){int*d=D[p],ch=0;for(int k=0;k<K;k++)ch|=d[k];if(ch){float e[K];for(int k=0;k<K;k++)e[k]=(float)d[k]/M;for(int j=0;j<ln[p];j++){float*s=y->s[lst[p][j]];for(int k=0;k<K;k++)s[k]+=e[k];}}}
      y->L=lossOf(y->s)+LOST*(lost()+dl/wt);}
      sd[t]=rs;}
    it+=nth;int best=-1;double bl=1e9;for(int t=0;t<nth;t++){aff+=tr[t].na;double e=tr[t].L;if(e<bl){bl=e;best=t;}}
    if(bl<thr){Try*y=&tr[best];acc++;P[y->i]=y->q;
      for(int a=0;a<y->na;a++){int p=y->p[a],m=y->m[a];Path*h=&path[p][m];cnt[p][h->bin<0?K:lab[h->bin]]--;memset(h->vis,0,sizeof h->vis);h->bin=drop(st[p][m],-1,0,h->vis,h,0,0);cnt[p][h->bin<0?K:lab[h->bin]]++;}
      float(*z)[K]=S;S=y->s;y->s=z;L=y->L;slopes();}
    if(snap&&it>=nextSnap){nextSnap=nextSnap?nextSnap*2:125;char nm[300];sprintf(nm,"%s.snap%02d",out,nsnap++);save(nm);}
    if((it/nth)%100==0){int b=U()*NS,o=lab[b],n=U()*(K+GUT),b2=U()*NS;int sw=U()<.5,o2=lab[b2];if(sw){lab[b]=o2;lab[b2]=o;}else lab[b]=n>=K?K+1:n;
      recount();build();double z=lossOf(S)+LOST*lost();if(z<L)L=z;else{lab[b]=o;if(sw){lab[b2]=o2;lab[b]=o;}recount();build();}slopes();}
    if((it/nth)%refresh==0){newStarts();newBatch();runAll();build();slopes();double L2=lossOf(S)+LOST*lost();
      if(now-tl>secs/6){tl=now;double a[2],e,l;test(a,&e,&l);printf("%4.0fs it %ld acc %ld aff %.0f loss %.4f fresh %.4f | test x1 %.4f x3 %.4f x200 %.4f lost %.4f\n",now-t0,it,acc,(double)aff/it,L,L2,a[0],a[1],e,l);fflush(stdout);}
      L=L2;}
  }
  double a[2],e,l;test(a,&e,&l);int on=0;for(int i=0;i<NP;i++)on+=P[i].on;printf("END it %ld test x1 %.4f x3 %.4f x200 %.4f lost %.4f pegs %d fresh %.4f\n",it,a[0],a[1],e,l,on,L);
  save(out);
}
